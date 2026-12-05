import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { env, isLiveProviderConfigured } from '../config/env.js';

export type AttachmentKind = 'image' | 'document' | 'audio';

const ALLOWED_EXTENSIONS: Record<string, AttachmentKind> = {
  '.png': 'image',
  '.jpg': 'image',
  '.jpeg': 'image',
  '.webp': 'image',
  '.gif': 'image',
  '.txt': 'document',
  '.md': 'document',
  '.csv': 'document',
  '.json': 'document',
  '.pdf': 'document',
  '.mp3': 'audio',
  '.wav': 'audio',
  '.webm': 'audio',
  '.ogg': 'audio',
  '.m4a': 'audio',
};

const ALLOWED_MIMES: Record<AttachmentKind, string[]> = {
  image: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
  document: [
    'text/plain',
    'text/markdown',
    'text/csv',
    'application/csv',
    'application/json',
    'application/pdf',
    'application/octet-stream',
  ],
  audio: [
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/wave',
    'audio/x-wav',
    'audio/webm',
    'video/webm',
    'audio/ogg',
    'audio/mp4',
    'audio/m4a',
    'audio/x-m4a',
  ],
};

export function classifyUpload(
  originalName: string,
  mimeType: string
): { kind: AttachmentKind; ext: string } | null {
  const ext = path.extname(originalName).toLowerCase();
  const kind = ALLOWED_EXTENSIONS[ext];
  if (!kind) return null;

  const cleanMime = mimeType.split(';')[0].trim().toLowerCase();
  const allowedMimes = ALLOWED_MIMES[kind];
  if (!allowedMimes.includes(cleanMime) && !(kind === 'document' && cleanMime.startsWith('text/'))) {
    return null;
  }

  return { kind, ext };
}

export function verifyMagicBytes(buffer: Buffer, ext: string): boolean {
  if (buffer.length === 0) return false;
  if (ext === '.png') {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (ext === '.gif') {
    return buffer.subarray(0, 4).toString('ascii') === 'GIF8';
  }
  if (ext === '.webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (ext === '.pdf') {
    return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  }
  if (ext === '.wav') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WAVE'
    );
  }
  if (ext === '.ogg') {
    return buffer.subarray(0, 4).toString('ascii') === 'OggS';
  }
  // Text formats (.txt, .md, .csv, .json) must not contain null bytes
  if (['.txt', '.md', '.csv', '.json'].includes(ext)) {
    const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
    return !sample.includes(0x00);
  }
  return true;
}

export function getImageDimensions(buffer: Buffer, ext: string): string | null {
  try {
    if (ext === '.png' && buffer.length >= 24) {
      const w = buffer.readUInt32BE(16);
      const h = buffer.readUInt32BE(20);
      return `${w}x${h}px`;
    }
    if (ext === '.gif' && buffer.length >= 10) {
      const w = buffer.readUInt16LE(6);
      const h = buffer.readUInt16LE(8);
      return `${w}x${h}px`;
    }
  } catch {
    return null;
  }
  return null;
}

export async function extractDocumentText(buffer: Buffer, ext: string): Promise<string> {
  if (['.txt', '.md', '.csv', '.json'].includes(ext)) {
    return buffer.toString('utf8').slice(0, 24000);
  }
  if (ext === '.pdf') {
    try {
      const pdfMod = await import('pdf-parse/lib/pdf-parse.js');
      const parser =
        typeof pdfMod === 'function'
          ? (pdfMod as (buf: Buffer) => Promise<{ text: string }>)
          : pdfMod.default;
      if (parser) {
        const result = await parser(buffer);
        if (result?.text?.trim()) {
          return result.text.trim().slice(0, 24000);
        }
      }
    } catch {
      // Fallback: extract readable ASCII strings if PDF parser fails on custom/minimal PDFs
      const raw = buffer.toString('latin1');
      const matches = raw.match(/\(([^()]{3,200})\)/g);
      if (matches && matches.length > 0) {
        return matches
          .map((m) => m.slice(1, -1))
          .join(' ')
          .slice(0, 12000);
      }
    }
    return '[PDF uploaded — no selectable text layer detected]';
  }
  return '';
}

export async function transcribeAudioBuffer(
  buffer: Buffer,
  originalName: string,
  mimeType: string
): Promise<{ transcript: string; mode: 'live' | 'mock' }> {
  if (isLiveProviderConfigured('openai')) {
    try {
      const form = new FormData();
      const blob = new Blob([new Uint8Array(buffer)], { type: mimeType || 'audio/webm' });
      form.append('file', blob, originalName);
      form.append('model', 'whisper-1');

      const resp = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.OPENAI_API_KEY}`,
        },
        body: form,
      });
      if (resp.ok) {
        const data = (await resp.json()) as { text?: string };
        if (data.text) {
          return { transcript: data.text.trim(), mode: 'live' };
        }
      }
    } catch {
      // Fall back cleanly to mock transcription
    }
  }

  const kb = Math.max(1, Math.round(buffer.length / 1024));
  return {
    transcript: `[Mock Speech-to-Text for "${originalName}" (${kb} KB)]: "Hi Nova, please summarize the key action items from this audio recording and organize them into a quick checklist."`,
    mode: 'mock',
  };
}

export async function saveUploadedFile(params: {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
}): Promise<{
  storedName: string;
  kind: AttachmentKind;
  extractedText: string | null;
  transcript: string | null;
}> {
  const classified = classifyUpload(params.originalName, params.mimeType);
  if (!classified) {
    throw new Error('Unsupported file type. Allowed: PNG, JPG, WEBP, GIF, PDF, TXT, MD, CSV, JSON, MP3, WAV, WEBM, OGG, M4A.');
  }

  if (!verifyMagicBytes(params.buffer, classified.ext)) {
    throw new Error('File contents do not match the declared file extension.');
  }

  const safeStoredName = `${crypto.randomUUID()}${classified.ext}`;
  const fullPath = path.join(env.UPLOAD_DIR, safeStoredName);
  fs.mkdirSync(env.UPLOAD_DIR, { recursive: true });
  fs.writeFileSync(fullPath, params.buffer);

  let extractedText: string | null = null;
  let transcript: string | null = null;

  if (classified.kind === 'document') {
    extractedText = await extractDocumentText(params.buffer, classified.ext);
  } else if (classified.kind === 'image') {
    const dims = getImageDimensions(params.buffer, classified.ext);
    extractedText = `Image file: ${params.originalName} (${classified.ext.slice(1).toUpperCase()}${dims ? `, ${dims}` : ''}, ${Math.round(params.buffer.length / 1024)} KB)`;
  } else if (classified.kind === 'audio') {
    const stt = await transcribeAudioBuffer(params.buffer, params.originalName, params.mimeType);
    transcript = stt.transcript;
  }

  return {
    storedName: safeStoredName,
    kind: classified.kind,
    extractedText,
    transcript,
  };
}

export function deleteStoredFile(storedName: string): void {
  const safeBase = path.basename(storedName);
  const fullPath = path.join(env.UPLOAD_DIR, safeBase);
  if (fs.existsSync(fullPath)) {
    try {
      fs.unlinkSync(fullPath);
    } catch {
      // Ignore cleanup failures
    }
  }
}
