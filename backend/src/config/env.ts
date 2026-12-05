import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, '../..');

dotenv.config({ path: path.join(backendRoot, '.env') });

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  JWT_SECRET: z.string().min(16).default('dev_local_secret_change_me_in_production_32chars_min'),
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  AI_MODE: z.enum(['auto', 'mock', 'live']).default('auto'),
  OPENAI_API_KEY: z.string().optional().default(''),
  GEMINI_API_KEY: z.string().optional().default(''),
  MAX_FILE_SIZE_MB: z.coerce.number().min(1).max(25).default(10),
  DB_PATH: z.string().optional(),
  UPLOAD_DIR: z.string().optional(),
});

const parsed = envSchema.parse(process.env);

export const env = {
  ...parsed,
  BACKEND_ROOT: backendRoot,
  DATA_DIR: path.dirname(parsed.DB_PATH || path.join(backendRoot, 'data', 'novachat.sqlite')),
  DB_PATH: parsed.DB_PATH || path.join(backendRoot, 'data', 'novachat.sqlite'),
  UPLOAD_DIR: parsed.UPLOAD_DIR || path.join(backendRoot, 'uploads'),
  MAX_FILE_SIZE_BYTES: parsed.MAX_FILE_SIZE_MB * 1024 * 1024,
  hasOpenAI: parsed.OPENAI_API_KEY.trim().length > 0,
  hasGemini: parsed.GEMINI_API_KEY.trim().length > 0,
};

export function isLiveProviderConfigured(provider: 'openai' | 'gemini' | 'mock'): boolean {
  if (env.AI_MODE === 'mock' || provider === 'mock') return false;
  if (provider === 'openai') return env.hasOpenAI;
  if (provider === 'gemini') return env.hasGemini;
  return false;
}
