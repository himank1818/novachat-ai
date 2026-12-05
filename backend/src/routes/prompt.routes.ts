import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';

export const promptRouter = Router();
promptRouter.use(requireAuth);

const createPromptSchema = z.object({
  title: z.string().trim().min(2).max(80),
  category: z.string().trim().min(1).max(32).default('General'),
  content: z.string().trim().min(3).max(4000),
});

function ensureDefaultPrompts(userId: string) {
  const db = getDb();
  const row = db
    .prepare('SELECT COUNT(*) as cnt FROM prompt_templates WHERE user_id = ?')
    .get(userId) as { cnt: number };
  if (row.cnt > 0) return;

  const now = new Date().toISOString();
  const starters = [
    {
      title: 'Code Review & Security Audit',
      category: 'Coding',
      content: 'Review this code for bugs, security risks, edge cases, and readability improvements:\n\n',
    },
    {
      title: 'Summarize in 5 Bullet Points',
      category: 'Productivity',
      content: 'Summarize the following content into 5 crisp bullet points with key takeaways and action items:\n\n',
    },
    {
      title: 'Explain Like I Am 12 (Hinglish)',
      category: 'Learning',
      content: 'Explain this topic in simple Hinglish with a real-life example:\n\n',
    },
    {
      title: 'Morning Phone Routine Check',
      category: 'Phone',
      content: 'Mere phone ki battery kitni hai aur latest notifications dikhao',
    },
  ];
  for (const s of starters) {
    db.prepare(
      `INSERT INTO prompt_templates (id, user_id, title, category, content, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(crypto.randomUUID(), userId, s.title, s.category, s.content, now);
  }
}

promptRouter.get('/', (req, res) => {
  ensureDefaultPrompts(req.user!.id);
  const db = getDb();
  const rows = db
    .prepare('SELECT id, title, category, content, created_at FROM prompt_templates WHERE user_id = ? ORDER BY created_at DESC')
    .all(req.user!.id) as unknown as Array<{
    id: string;
    title: string;
    category: string;
    content: string;
    created_at: string;
  }>;

  res.json({
    prompts: rows.map((r) => ({
      id: r.id,
      title: r.title,
      category: r.category,
      content: r.content,
      createdAt: r.created_at,
    })),
  });
});

promptRouter.post('/', (req, res, next) => {
  try {
    const data = createPromptSchema.parse(req.body);
    const db = getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO prompt_templates (id, user_id, title, category, content, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, req.user!.id, data.title, data.category, data.content, now);

    res.status(201).json({
      prompt: {
        id,
        title: data.title,
        category: data.category,
        content: data.content,
        createdAt: now,
      },
    });
  } catch (err) {
    next(err);
  }
});

promptRouter.delete('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const del = db
      .prepare('DELETE FROM prompt_templates WHERE id = ? AND user_id = ?')
      .run(String(req.params.id), req.user!.id);
    if (del.changes === 0) throw new HttpError(404, 'Prompt template not found.');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
