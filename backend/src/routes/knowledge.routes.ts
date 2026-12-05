import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import { z } from 'zod';
import { env } from '../config/env.js';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { extractDocumentText } from '../services/file.service.js';

export const knowledgeRouter = Router();
knowledgeRouter.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_FILE_SIZE_BYTES, files: 1 },
});

const noteSchema = z.object({
  title: z.string().trim().min(1).max(120),
  content: z.string().trim().min(2).max(24000),
  sourceType: z.enum(['note', 'file', 'url']).default('note'),
});

export interface KnowledgeRow {
  id: string;
  title: string;
  source_type: string;
  content: string;
  created_at: string;
}

export function retrieveRelevantKnowledge(
  db: DatabaseSync,
  userId: string,
  query: string
): string {
  const rows = db
    .prepare(
      'SELECT id, title, source_type, content, created_at FROM knowledge_items WHERE user_id = ? ORDER BY created_at DESC LIMIT 30'
    )
    .all(userId) as unknown as KnowledgeRow[];

  if (rows.length === 0) return '';

  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);

  const scored = rows.map((row) => {
    const hay = `${row.title} ${row.content}`.toLowerCase();
    let score = row.source_type === 'note' ? 1 : 0;
    for (const tok of tokens) {
      if (hay.includes(tok)) score += 2;
    }
    return { row, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, 4).map((s) => `[${s.row.title}]: ${s.row.content.slice(0, 1000)}`);
  return top.join('\n\n');
}

knowledgeRouter.get('/', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT id, title, source_type, content, created_at FROM knowledge_items WHERE user_id = ? ORDER BY created_at DESC')
    .all(req.user!.id) as unknown as KnowledgeRow[];

  res.json({
    items: rows.map((r) => ({
      id: r.id,
      title: r.title,
      sourceType: r.source_type,
      content: r.content,
      createdAt: r.created_at,
    })),
  });
});

knowledgeRouter.post('/', (req, res, next) => {
  try {
    const data = noteSchema.parse(req.body);
    const db = getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO knowledge_items (id, user_id, title, source_type, content, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, req.user!.id, data.title, data.sourceType, data.content, now);

    res.status(201).json({
      item: {
        id,
        title: data.title,
        sourceType: data.sourceType,
        content: data.content,
        createdAt: now,
      },
    });
  } catch (err) {
    next(err);
  }
});

knowledgeRouter.post('/upload', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) throw new HttpError(400, 'No document provided.');
    const ext = path.extname(req.file.originalname).toLowerCase();
    if (!['.txt', '.md', '.csv', '.json', '.pdf'].includes(ext)) {
      throw new HttpError(400, 'Knowledge Base accepts .txt, .md, .csv, .json, or .pdf files.');
    }

    const extracted = await extractDocumentText(req.file.buffer, ext);
    if (!extracted.trim()) {
      throw new HttpError(400, 'Could not extract readable text from file.');
    }

    const db = getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const title = req.file.originalname.slice(0, 120);

    db.prepare(
      `INSERT INTO knowledge_items (id, user_id, title, source_type, content, created_at)
       VALUES (?, ?, ?, 'file', ?, ?)`
    ).run(id, req.user!.id, title, extracted.slice(0, 24000), now);

    res.status(201).json({
      item: {
        id,
        title,
        sourceType: 'file',
        content: extracted.slice(0, 24000),
        createdAt: now,
      },
    });
  } catch (err) {
    next(err);
  }
});

knowledgeRouter.delete('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const del = db
      .prepare('DELETE FROM knowledge_items WHERE id = ? AND user_id = ?')
      .run(String(req.params.id), req.user!.id);
    if (del.changes === 0) throw new HttpError(404, 'Knowledge item not found.');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
