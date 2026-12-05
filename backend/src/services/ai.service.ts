import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { env, isLiveProviderConfigured } from '../config/env.js';
import { getModelById } from '../config/models.js';
import { getPersonaById } from '../config/personas.js';
import type { AttachmentRecord, MessageRecord } from '../types.js';
import { generateMockResponse } from './mockAi.service.js';

export interface StreamOptions {
  modelId: string;
  personaId: string;
  chatSystemPrompt: string;
  userDefaultInstructions: string;
  temperature: number;
  history: MessageRecord[];
  userPrompt: string;
  attachments: AttachmentRecord[];
  webSearch?: boolean;
  signal: AbortSignal;
  onToken: (chunk: string) => void;
}

export interface StreamResult {
  content: string;
  mode: 'live' | 'mock';
  tokensUsed: number;
  fallbackReason?: string;
}

function composeSystemPrompt(opts: StreamOptions): string {
  const persona = getPersonaById(opts.personaId);
  const parts = [persona.systemPrompt];
  if (opts.userDefaultInstructions.trim()) {
    parts.push(`User global instructions:\n${opts.userDefaultInstructions.trim()}`);
  }
  if (opts.chatSystemPrompt.trim()) {
    parts.push(`Chat-specific instructions:\n${opts.chatSystemPrompt.trim()}`);
  }
  return parts.join('\n\n');
}

function buildAttachmentContextText(attachments: AttachmentRecord[]): string {
  if (attachments.length === 0) return '';
  const blocks = attachments.map((att) => {
    if (att.kind === 'document' && att.extracted_text) {
      return `[Attached Document: ${att.original_name}]\n${att.extracted_text.slice(0, 6000)}`;
    }
    if (att.kind === 'audio' && att.transcript) {
      return `[Attached Audio: ${att.original_name}]\nTranscript: ${att.transcript}`;
    }
    return `[Attached ${att.kind}: ${att.original_name} (${att.mime_type})]`;
  });
  return `\n\n--- Attached Context ---\n${blocks.join('\n\n')}`;
}

async function readUpstreamError(resp: Response, provider: string): Promise<string> {
  try {
    const json = (await resp.json()) as { error?: { message?: string } };
    if (json?.error?.message) {
      return `${provider} API error (${resp.status}): ${json.error.message}`;
    }
  } catch {
    // Ignore non-JSON error body
  }
  return `${provider} API error (${resp.status})`;
}

async function streamOpenAI(opts: StreamOptions, systemPrompt: string): Promise<string> {
  const messages: Array<{ role: string; content: unknown }> = [
    { role: 'system', content: systemPrompt },
  ];

  for (const m of opts.history) {
    if (m.role === 'user' || m.role === 'assistant') {
      messages.push({ role: m.role, content: m.content });
    }
  }

  const attachmentText = buildAttachmentContextText(opts.attachments);
  const imageAttachments = opts.attachments.filter((a) => a.kind === 'image');

  if (imageAttachments.length > 0) {
    const contentParts: Array<Record<string, unknown>> = [
      { type: 'text', text: `${opts.userPrompt}${attachmentText}` },
    ];
    for (const img of imageAttachments) {
      const filePath = path.join(env.UPLOAD_DIR, path.basename(img.stored_name));
      if (fs.existsSync(filePath)) {
        const b64 = fs.readFileSync(filePath).toString('base64');
        contentParts.push({
          type: 'image_url',
          image_url: { url: `data:${img.mime_type};base64,${b64}` },
        });
      }
    }
    messages.push({ role: 'user', content: contentParts });
  } else {
    messages.push({ role: 'user', content: `${opts.userPrompt}${attachmentText}` });
  }

  const resp = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: opts.modelId,
      messages,
      temperature: opts.temperature,
      stream: true,
    }),
    signal: opts.signal,
  });

  if (!resp.ok || !resp.body) {
    throw new Error(await readUpstreamError(resp, 'OpenAI'));
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const data = trimmed.slice(5).trim();
      if (data === '[DONE]') return fullText;
      try {
        const parsed = JSON.parse(data) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const delta = parsed.choices?.[0]?.delta?.content;
        if (delta) {
          fullText += delta;
          opts.onToken(delta);
        }
      } catch {
        // Ignore partial JSON lines
      }
    }
  }
  return fullText;
}

const LEGACY_GEMINI_MODEL_MAP: Record<string, string> = {
  'gemini-2.5-flash': 'gemini-3.5-flash-lite',
  'gemini-2.5-pro': 'gemini-flash-latest',
};

const FAST_GEMINI_FALLBACK = 'gemini-3.5-flash-lite';

async function streamGeminiOnce(
  opts: StreamOptions,
  systemPrompt: string,
  targetGeminiModel: string
): Promise<string> {
  const contents: Array<{ role: string; parts: Array<Record<string, unknown>> }> = [];

  for (const m of opts.history) {
    if (m.role !== 'user' && m.role !== 'assistant') continue;
    if (m.status === 'error' || !m.content.trim()) continue;
    const role = m.role === 'assistant' ? 'model' : 'user';
    const prev = contents[contents.length - 1];
    if (prev && prev.role === role) {
      prev.parts.push({ text: m.content });
    } else {
      contents.push({ role, parts: [{ text: m.content }] });
    }
  }

  const attachmentText = buildAttachmentContextText(opts.attachments);
  const currentParts: Array<Record<string, unknown>> = [
    { text: `${opts.userPrompt}${attachmentText}` },
  ];

  for (const media of opts.attachments.filter((a) => a.kind === 'image' || a.kind === 'audio')) {
    const filePath = path.join(env.UPLOAD_DIR, path.basename(media.stored_name));
    if (fs.existsSync(filePath)) {
      currentParts.push({
        inline_data: {
          mime_type: media.mime_type,
          data: fs.readFileSync(filePath).toString('base64'),
        },
      });
    }
  }

  const prev = contents[contents.length - 1];
  if (prev && prev.role === 'user') {
    prev.parts.push(...currentParts);
  } else {
    contents.push({ role: 'user', parts: currentParts });
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    targetGeminiModel
  )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(env.GEMINI_API_KEY)}`;

  const requestSignal = AbortSignal.any([opts.signal, AbortSignal.timeout(15000)]);

  const requestBody: Record<string, unknown> = {
    system_instruction: { parts: [{ text: systemPrompt }] },
    contents,
    generationConfig: { temperature: opts.temperature },
  };
  if (opts.webSearch) {
    requestBody.tools = [{ google_search: {} }];
  }

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody),
    signal: requestSignal,
  });

  if (!resp.ok || !resp.body) {
    throw new Error(await readUpstreamError(resp, 'Gemini'));
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';
  const sources = new Map<string, string>();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const data = trimmed.slice(5).trim();
      try {
        const parsed = JSON.parse(data) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string; thought?: boolean }> };
            groundingMetadata?: {
              groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
            };
          }>;
        };
        const candidate = parsed.candidates?.[0];
        const parts = candidate?.content?.parts ?? [];
        for (const part of parts) {
          if (part.thought || !part.text) continue;
          fullText += part.text;
          opts.onToken(part.text);
        }
        const chunks = candidate?.groundingMetadata?.groundingChunks ?? [];
        for (const ch of chunks) {
          if (ch.web?.uri) {
            sources.set(ch.web.uri, ch.web.title || ch.web.uri);
          }
        }
      } catch {
        // Ignore non-JSON fragments
      }
    }
  }

  if (sources.size > 0) {
    const sourceLines = Array.from(sources.entries())
      .slice(0, 5)
      .map(([uri, title]) => `- [${title}](${uri})`)
      .join('\n');
    const appendix = `\n\n**Web Sources:**\n${sourceLines}`;
    fullText += appendix;
    opts.onToken(appendix);
  }
  return fullText;
}

async function streamGemini(opts: StreamOptions, systemPrompt: string): Promise<string> {
  const targetGeminiModel = LEGACY_GEMINI_MODEL_MAP[opts.modelId] ?? opts.modelId;
  try {
    return await streamGeminiOnce(opts, systemPrompt, targetGeminiModel);
  } catch (err) {
    if (opts.signal.aborted || targetGeminiModel === FAST_GEMINI_FALLBACK) {
      throw err;
    }
    // Fail over quickly to Flash-Lite if a heavier Gemini model stalls or hits quota
    return await streamGeminiOnce(opts, systemPrompt, FAST_GEMINI_FALLBACK);
  }
}

async function streamMock(opts: StreamOptions, systemPrompt: string): Promise<string> {
  const model = getModelById(opts.modelId);
  const persona = getPersonaById(opts.personaId);
  const fullText = generateMockResponse({
    prompt: opts.userPrompt,
    model,
    persona,
    systemPrompt,
    history: opts.history,
    attachments: opts.attachments,
  });

  // Stream smoothly in small word/token chunks
  const tokens = fullText.match(/\S+\s*/g) ?? [fullText];
  let emitted = '';
  const delayMs = env.NODE_ENV === 'test' ? 1 : 18;

  for (const token of tokens) {
    if (opts.signal.aborted) {
      return emitted;
    }
    emitted += token;
    opts.onToken(token);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return emitted;
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export async function streamAssistantReply(opts: StreamOptions): Promise<StreamResult> {
  const model = getModelById(opts.modelId);
  const systemPrompt = composeSystemPrompt(opts);

  if (isLiveProviderConfigured(model.provider)) {
    try {
      const content =
        model.provider === 'openai'
          ? await streamOpenAI(opts, systemPrompt)
          : await streamGemini(opts, systemPrompt);
      return {
        content,
        mode: 'live',
        tokensUsed: estimateTokens(`${systemPrompt}\n${opts.userPrompt}\n${content}`),
      };
    } catch (err) {
      if (opts.signal.aborted) {
        return { content: '', mode: 'live', tokensUsed: 0 };
      }
      const message = err instanceof Error ? err.message : 'Live provider unavailable';
      const fallbackContent = await streamMock(opts, systemPrompt);
      return {
        content: fallbackContent,
        mode: 'mock',
        tokensUsed: estimateTokens(`${opts.userPrompt}\n${fallbackContent}`),
        fallbackReason: message,
      };
    }
  }

  const content = await streamMock(opts, systemPrompt);
  const webNote = opts.webSearch
    ? `\n\n*(Mock Web Grounding active for "${opts.userPrompt.slice(0, 60)}" — switch to a Live Gemini model for real Google Search results.)*`
    : '';
  if (webNote) opts.onToken(webNote);
  const full = content + webNote;
  return {
    content: full,
    mode: 'mock',
    tokensUsed: estimateTokens(`${opts.userPrompt}\n${full}`),
  };
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function buildGradientPngBuffer(width = 320, height = 200): Buffer {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      const px = rowStart + 1 + x * 4;
      raw[px] = Math.round(79 + (x / width) * 140);
      raw[px + 1] = Math.round(70 + (y / height) * 110);
      raw[px + 2] = Math.round(229 - (x / width) * 60);
      raw[px + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function sanitizeSvg(rawSvg: string): string | null {
  const match = rawSvg.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return null;
  const cleaned = match[0]
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, '')
    .replace(/javascript:/gi, '');
  if (!cleaned.toLowerCase().includes('<svg')) return null;
  return cleaned;
}

export async function generateImageBuffer(prompt: string): Promise<{
  buffer: Buffer;
  mimeType: string;
  ext: string;
  caption: string;
  mode: 'live' | 'mock';
}> {
  if (isLiveProviderConfigured('gemini')) {
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent?key=${encodeURIComponent(
          env.GEMINI_API_KEY
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
          }),
          signal: AbortSignal.timeout(20000),
        }
      );
      if (resp.ok) {
        const json = (await resp.json()) as {
          candidates?: Array<{
            content?: {
              parts?: Array<{
                text?: string;
                inlineData?: { mimeType?: string; data?: string };
                inline_data?: { mime_type?: string; data?: string };
              }>;
            };
          }>;
        };
        const parts = json.candidates?.[0]?.content?.parts ?? [];
        let caption = '';
        for (const p of parts) {
          if (p.text) caption += p.text;
          const inline = p.inlineData ?? p.inline_data;
          const b64 = inline?.data;
          const mime =
            (inline && 'mimeType' in inline ? inline.mimeType : undefined) ??
            (inline && 'mime_type' in inline ? inline.mime_type : undefined) ??
            'image/png';
          if (b64) {
            const ext = mime.includes('jpeg') ? '.jpg' : mime.includes('webp') ? '.webp' : '.png';
            return {
              buffer: Buffer.from(b64, 'base64'),
              mimeType: mime,
              ext,
              caption: caption.trim() || `Generated image for: **"${prompt}"**`,
              mode: 'live',
            };
          }
        }
      }
    } catch {
      // Fall through to live vector SVG illustration via Gemini Flash-Lite
    }

    try {
      const svgResp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(
          env.GEMINI_API_KEY
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `Create a rich, colorful, detailed, cute 512x384 SVG illustration for: "${prompt}".
Use gradients, layered shapes, shadows, and clear visual details so it looks like a polished vector illustration.
Output ONLY the raw <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 384" width="512" height="384">...</svg> code with no markdown fences and no scripts.`,
                  },
                ],
              },
            ],
            generationConfig: { temperature: 0.7 },
          }),
          signal: AbortSignal.timeout(12000),
        }
      );
      if (svgResp.ok) {
        const svgJson = (await svgResp.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const rawText = svgJson.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
        const cleanSvg = sanitizeSvg(rawText);
        if (cleanSvg) {
          return {
            buffer: Buffer.from(cleanSvg, 'utf8'),
            mimeType: 'image/svg+xml',
            ext: '.svg',
            caption: `Generated custom vector illustration for **"${prompt}"** *(Gemini Free-Tier SVG Mode — enable billing on \`gemini-3.1-flash-image\` for photorealistic PNGs)*.`,
            mode: 'live',
          };
        }
      }
    } catch {
      // Fall back to Mock PNG
    }
  }

  return {
    buffer: buildGradientPngBuffer(),
    mimeType: 'image/png',
    ext: '.png',
    caption: `Generated preview image *(Mock Image Fallback)* for: **"${prompt}"**`,
    mode: 'mock',
  };
}
