import { isLiveProviderConfigured } from './env.js';

export type ModelCapability = 'text' | 'vision' | 'documents' | 'audio' | 'reasoning' | 'fast';

export interface AIModelConfig {
  id: string;
  name: string;
  provider: 'openai' | 'gemini' | 'mock';
  tagline: string;
  description: string;
  capabilities: ModelCapability[];
  contextWindow: number;
  maxOutputTokens: number;
  speedTier: 'Fast' | 'Balanced' | 'Deep';
  limitsNote: string;
  supportsVision: boolean;
  supportsDocuments: boolean;
  supportsAudio: boolean;
}

export const AI_MODELS: AIModelConfig[] = [
  {
    id: 'nova-fast',
    name: 'Nova Fast (Mock / Local)',
    provider: 'mock',
    tagline: 'Instant, zero-cost built-in demo model',
    description:
      'Built-in local mock model with streaming Markdown, code blocks, tables, document summarization, and image inspection.',
    capabilities: ['text', 'vision', 'documents', 'audio', 'fast'],
    contextWindow: 128000,
    maxOutputTokens: 8192,
    speedTier: 'Fast',
    limitsNote: 'Simulated AI responses for local dev & demo without external API keys.',
    supportsVision: true,
    supportsDocuments: true,
    supportsAudio: true,
  },
  {
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash-Lite',
    provider: 'gemini',
    tagline: 'Ultra-fast & lightweight multimodal (~1s)',
    description:
      'High-throughput Gemini model tuned for instant replies, summaries, Q&A, vision, documents, and coding.',
    capabilities: ['text', 'vision', 'documents', 'audio', 'fast'],
    contextWindow: 1000000,
    maxOutputTokens: 8192,
    speedTier: 'Fast',
    limitsNote: 'Fastest live Gemini model (~1s first token); requires GEMINI_API_KEY.',
    supportsVision: true,
    supportsDocuments: true,
    supportsAudio: true,
  },
  {
    id: 'gemini-3.5-flash',
    name: 'Gemini 3.5 Flash (Thinking)',
    provider: 'gemini',
    tagline: 'Deep thinking & 1M context window',
    description:
      'Thinking-enabled multimodal model for deeper reasoning, complex analysis, vision, and long documents.',
    capabilities: ['text', 'vision', 'documents', 'audio', 'reasoning'],
    contextWindow: 1000000,
    maxOutputTokens: 8192,
    speedTier: 'Deep',
    limitsNote: 'Uses internal reasoning tokens (10-25s latency; auto-fails over to Flash-Lite if stalled).',
    supportsVision: true,
    supportsDocuments: true,
    supportsAudio: true,
  },
  {
    id: 'gemini-flash-latest',
    name: 'Gemini Flash Latest',
    provider: 'gemini',
    tagline: 'Balanced reasoning & multimodal alias',
    description:
      'Always points to the latest stable Gemini Flash release for coding, analysis, vision, and structured tables.',
    capabilities: ['text', 'vision', 'documents', 'audio', 'reasoning'],
    contextWindow: 1000000,
    maxOutputTokens: 16384,
    speedTier: 'Balanced',
    limitsNote: '1M token context; requires GEMINI_API_KEY for live mode.',
    supportsVision: true,
    supportsDocuments: true,
    supportsAudio: true,
  },
  {
    id: 'gpt-4o-mini',
    name: 'GPT-4o Mini',
    provider: 'openai',
    tagline: 'Lightweight, balanced & vision-ready',
    description:
      'Responsive general-purpose model for quick Q&A, concise summaries, and image understanding.',
    capabilities: ['text', 'vision', 'documents', 'fast'],
    contextWindow: 128000,
    maxOutputTokens: 16384,
    speedTier: 'Fast',
    limitsNote: '128K context; requires OPENAI_API_KEY for live mode (Mock fallback if unset).',
    supportsVision: true,
    supportsDocuments: true,
    supportsAudio: false,
  },
  {
    id: 'gpt-4o',
    name: 'GPT-4o',
    provider: 'openai',
    tagline: 'Flagship multimodal & structured output',
    description:
      'Versatile flagship model excelling at nuanced writing, code generation, tables, and visual reasoning.',
    capabilities: ['text', 'vision', 'documents', 'reasoning'],
    contextWindow: 128000,
    maxOutputTokens: 16384,
    speedTier: 'Balanced',
    limitsNote: '128K context; requires OPENAI_API_KEY for live mode (Mock fallback if unset).',
    supportsVision: true,
    supportsDocuments: true,
    supportsAudio: false,
  },
];

export const DEFAULT_MODEL_ID = 'gemini-3.5-flash-lite';

export function getModelById(modelId: string): AIModelConfig {
  return AI_MODELS.find((m) => m.id === modelId) ?? AI_MODELS[0];
}

export function serializeModelsWithAvailability() {
  return AI_MODELS.map((m) => ({
    ...m,
    mode: isLiveProviderConfigured(m.provider) ? ('live' as const) : ('mock' as const),
  }));
}
