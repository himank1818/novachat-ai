import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { DEFAULT_MODEL_ID } from '../config/models.js';
import { hashPassword } from '../services/auth.service.js';

export const DEMO_USER_EMAIL = 'demo@novachat.local';
export const DEMO_USER_PASS = 'DemoPass123!';

export function seedDemoData(db: DatabaseSync): void {
  const existing = db
    .prepare('SELECT id FROM users WHERE email = ?')
    .get(DEMO_USER_EMAIL) as { id: string } | undefined;

  if (existing) return;

  const now = new Date();
  const iso = (offsetMinutes: number) =>
    new Date(now.getTime() - offsetMinutes * 60_000).toISOString();

  const userId = crypto.randomUUID();
  const passwordHash = hashPassword(DEMO_USER_PASS);

  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, is_guest, default_instructions, preferred_theme, created_at, updated_at)
     VALUES (?, ?, ?, ?, 0, ?, 'system', ?, ?)`
  ).run(
    userId,
    'Aarav Demo',
    DEMO_USER_EMAIL,
    passwordHash,
    'Always provide concise examples and highlight edge cases clearly.',
    iso(240),
    iso(10)
  );

  // Sample Chat 1: Pinned welcome & capabilities showcase
  const chat1Id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO chats (id, user_id, title, model_id, persona_id, system_prompt, temperature, max_context_messages, is_pinned, share_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'general', '', 0.7, 20, 1, NULL, ?, ?)`
  ).run(chat1Id, userId, 'Welcome to NovaChat AI — Quick Tour', DEFAULT_MODEL_ID, iso(120), iso(15));

  db.prepare(
    `INSERT INTO messages (id, chat_id, role, content, model_id, attachment_ids_json, status, feedback, created_at)
     VALUES (?, ?, 'user', ?, NULL, '[]', 'complete', NULL, ?)`
  ).run(
    crypto.randomUUID(),
    chat1Id,
    'Show me what you can do — markdown tables, code blocks, and voice/file features!',
    iso(119)
  );

  db.prepare(
    `INSERT INTO messages (id, chat_id, role, content, model_id, attachment_ids_json, status, feedback, created_at)
     VALUES (?, ?, 'assistant', ?, ?, '[]', 'complete', 'up', ?)`
  ).run(
    crypto.randomUUID(),
    chat1Id,
    `Welcome to **NovaChat AI**! Here is a quick overview of what you can explore right now:

### Built-in Capabilities
| Feature | What You Can Try | Shortcut / Tip |
| :--- | :--- | :--- |
| **Streaming Chat** | Real-time replies with Stop & Regenerate | \`Enter\` to send, \`Esc\` to stop |
| **Multimodal Uploads** | Attach PNG/JPG images, PDF/TXT/CSV docs, or audio | Click the paperclip in the composer |
| **Voice & Audio** | Dictate prompts via Mic & listen with Read Aloud | Click the mic or speaker icon |
| **Custom Personas** | Switch between Code Architect, Tutor, Analyst & more | Open **Chat Settings** in the header |

### Sample Syntax-Highlighted Code
\`\`\`typescript
export async function streamGreeting(name: string): Promise<string> {
  const cleanName = name.trim() || 'Explorer';
  return \`Hello, \${cleanName}! Ready to build something great.\`;
}
\`\`\`

> **Tip:** Press \`Ctrl + /\` (or \`?\`) anytime to view keyboard shortcuts, or attach a file below to test summarization and vision!`,
    DEFAULT_MODEL_ID,
    iso(118)
  );

  // Sample Chat 2: Code Architect persona
  const chat2Id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO chats (id, user_id, title, model_id, persona_id, system_prompt, temperature, max_context_messages, is_pinned, share_id, created_at, updated_at)
     VALUES (?, ?, ?, 'gemini-flash-latest', 'coder', 'Focus on clean TypeScript patterns and API security.', 0.3, 20, 0, NULL, ?, ?)`
  ).run(chat2Id, userId, 'REST API Security Checklist', iso(60), iso(50));

  db.prepare(
    `INSERT INTO messages (id, chat_id, role, content, model_id, attachment_ids_json, status, feedback, created_at)
     VALUES (?, ?, 'user', ?, NULL, '[]', 'complete', NULL, ?)`
  ).run(
    crypto.randomUUID(),
    chat2Id,
    'Give me a compact TypeScript Express middleware pattern for rate limiting and input validation.',
    iso(59)
  );

  db.prepare(
    `INSERT INTO messages (id, chat_id, role, content, model_id, attachment_ids_json, status, feedback, created_at)
     VALUES (?, ?, 'assistant', ?, 'gemini-flash-latest', '[]', 'complete', NULL, ?)`
  ).run(
    crypto.randomUUID(),
    chat2Id,
    `Here is a clean, production-friendly validation helper using **Zod** and **Express**:

\`\`\`typescript
import type { RequestHandler } from 'express';
import { z } from 'zod';

export function validateBody<T extends z.ZodTypeAny>(schema: T): RequestHandler {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      res.status(400).json({
        error: 'Validation failed',
        issues: result.error.flatten().fieldErrors,
      });
      return;
    }
    req.body = result.data;
    next();
  };
}
\`\`\`

### Key Security Guardrails
1. Store secrets in server-side \`.env\` files — never ship API keys to the client bundle.
2. Pair \`httpOnly\` cookies with \`SameSite=Lax\` and strict \`CORS_ORIGIN\`.
3. Enforce strict file size & MIME/extension checks before saving uploads.`,
    iso(58)
  );
}
