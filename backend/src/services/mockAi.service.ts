import type { AIModelConfig } from '../config/models.js';
import type { PersonaPreset } from '../config/personas.js';
import type { AttachmentRecord, MessageRecord } from '../types.js';

interface MockInput {
  prompt: string;
  model: AIModelConfig;
  persona: PersonaPreset;
  systemPrompt: string;
  history: MessageRecord[];
  attachments: AttachmentRecord[];
}

export function generateMockResponse(input: MockInput): string {
  const { prompt, model, persona, systemPrompt, history, attachments } = input;
  const lower = prompt.toLowerCase();

  const sections: string[] = [];

  // Handle multimodal attachments first
  const images = attachments.filter((a) => a.kind === 'image');
  const docs = attachments.filter((a) => a.kind === 'document');
  const audios = attachments.filter((a) => a.kind === 'audio');

  if (images.length > 0) {
    const imageList = images
      .map((img) => `- **${img.original_name}** — ${img.extracted_text || img.mime_type}`)
      .join('\n');
    sections.push(
      `### Image Inspection *(Mock Vision)*\n${imageList}\n\n**Observation:** In Mock Mode, I inspected the uploaded image metadata and context around your request (*"${prompt.slice(0, 120)}"*). Connect \`GEMINI_API_KEY\` or \`OPENAI_API_KEY\` in \`backend/.env\` for live pixel-level multimodal vision.`
    );
  }

  if (docs.length > 0) {
    const docSummaries = docs.map((doc) => {
      const raw = (doc.extracted_text || '').trim();
      const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
      const wordCount = raw ? raw.split(/\s+/).length : 0;
      const preview = lines.slice(0, 4).join('\n> ');
      return `#### Document: \`${doc.original_name}\` (${wordCount} words, ${lines.length} non-empty lines)\n${
        preview ? `> ${preview}` : '> *(No readable text extracted)*'
      }`;
    });
    sections.push(
      `### Document Summary *(Mock Analysis)*\n${docSummaries.join('\n\n')}\n\n**Key Takeaways:**\n1. Parsed document text safely on the backend.\n2. Ready to answer follow-up questions using this file in conversation context.`
    );
  }

  if (audios.length > 0) {
    const audioDetails = audios
      .map((a) => `- **${a.original_name}**: ${a.transcript || 'Transcribed successfully.'}`)
      .join('\n');
    sections.push(`### Audio Transcript\n${audioDetails}`);
  }

  // Domain-aware smart responses
  if (lower.includes('table') || lower.includes('compare') || persona.id === 'analyst') {
    sections.push(`Here is a structured comparison tailored to your prompt:

| Dimension | Option A (Fast Track) | Option B (Scalable) | Recommendation |
| :--- | :--- | :--- | :--- |
| **Setup Speed** | Minutes | Hours | Start with Option A |
| **Maintainability** | Moderate | High | Migrate as traffic grows |
| **Security Posture** | Standard validation | Strict auth + rate limits | Always enforce server-side |

**Next Steps:**
- Confirm your primary constraint (latency vs. depth).
- Iterate on the winning approach with concrete metrics.`);
  } else if (
    lower.includes('code') ||
    lower.includes('react') ||
    lower.includes('typescript') ||
    lower.includes('api') ||
    lower.includes('bug') ||
    persona.id === 'coder'
  ) {
    sections.push(`Here is a clean, modular implementation addressing **${prompt.slice(0, 80)}**:

\`\`\`typescript
export interface ChatRequest {
  chatId: string;
  prompt: string;
  temperature?: number;
}

export function buildValidatedPayload(input: ChatRequest): Required<ChatRequest> {
  const cleanPrompt = input.prompt.trim();
  if (!cleanPrompt) {
    throw new Error('Prompt cannot be empty.');
  }
  return {
    chatId: input.chatId,
    prompt: cleanPrompt,
    temperature: Math.min(1, Math.max(0, input.temperature ?? 0.7)),
  };
}
\`\`\`

- **Why this works:** Input is trimmed and bounded before hitting downstream services.
- **Tip:** Use the **Copy** button in the top-right corner of the code block above.`);
  } else if (persona.id === 'tutor') {
    sections.push(`Let's break **"${prompt.slice(0, 90)}"** down step by step:

1. **Core Idea:** Start by identifying the problem statement and desired output.
2. **Intuition:** Think of conversation context like a sliding window — recent turns carry the sharpest details.
3. **Quick Check:** Would you like to walk through a concrete example or try a short practice question next?`);
  } else if (sections.length === 0) {
    const contextCount = history.length;
    const customNote = systemPrompt.trim()
      ? `\n- **Active Instructions:** Applied your custom system prompt (\`${systemPrompt.trim().slice(0, 70)}${systemPrompt.trim().length > 70 ? '...' : ''}\`).`
      : '';

    sections.push(`You asked: **"${prompt.trim()}"**

Here is a helpful response generated in **Mock Mode** using **${model.name}** (${persona.name} persona):

- **Conversation Context:** Tracking **${contextCount}** prior message${contextCount === 1 ? '' : 's'} in this thread.${customNote}
- **What You Can Test Next:**
  1. Click **Stop** mid-stream or **Regenerate** after completion.
  2. Attach a \`.txt\`, \`.md\`, \`.pdf\`, image, or audio file to see multimodal handling.
  3. Switch models or personas in **Chat Settings**, or add an API key in \`backend/.env\` for live LLM output.`);
  }

  return sections.join('\n\n');
}
