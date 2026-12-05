import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { DEFAULT_MODEL_ID } from '../config/models.js';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { deleteStoredFile } from '../services/file.service.js';
import type { AttachmentRecord, ChatRecord, MessageRecord } from '../types.js';

export const chatRouter = Router();

chatRouter.use(requireAuth);

const createChatSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  modelId: z.string().trim().min(1).max(64).optional(),
  personaId: z.string().trim().min(1).max(64).optional(),
  systemPrompt: z.string().max(4000).optional(),
  temperature: z.number().min(0).max(2).optional(),
  maxContextMessages: z.number().int().min(2).max(50).optional(),
  folderName: z.string().trim().max(40).optional(),
});

const updateChatSchema = z.object({
  title: z.string().trim().min(1, 'Chat title cannot be empty').max(120).optional(),
  isPinned: z.boolean().optional(),
  folderName: z.string().trim().max(40).optional(),
  modelId: z.string().trim().min(1).max(64).optional(),
  personaId: z.string().trim().min(1).max(64).optional(),
  systemPrompt: z.string().max(4000).optional(),
  temperature: z.number().min(0).max(2).optional(),
  maxContextMessages: z.number().int().min(2).max(50).optional(),
});

export function serializeChat(row: ChatRecord) {
  return {
    id: row.id,
    title: row.title,
    modelId: row.model_id,
    personaId: row.persona_id,
    systemPrompt: row.system_prompt,
    temperature: row.temperature,
    maxContextMessages: row.max_context_messages,
    isPinned: Boolean(row.is_pinned),
    folderName: row.folder_name ?? '',
    shareId: row.share_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function hydrateMessages(messages: MessageRecord[], userId: string) {
  const db = getDb();
  const attachmentCache = new Map<string, AttachmentRecord>();

  return messages.map((m) => {
    let attachmentIds: string[] = [];
    try {
      attachmentIds = JSON.parse(m.attachment_ids_json) as string[];
    } catch {
      attachmentIds = [];
    }

    const attachments = attachmentIds
      .map((attId) => {
        if (!attachmentCache.has(attId)) {
          const row = db
            .prepare('SELECT * FROM attachments WHERE id = ? AND user_id = ?')
            .get(attId, userId) as AttachmentRecord | undefined;
          if (row) attachmentCache.set(attId, row);
        }
        const rec = attachmentCache.get(attId);
        if (!rec) return null;
        return {
          id: rec.id,
          originalName: rec.original_name,
          mimeType: rec.mime_type,
          kind: rec.kind,
          sizeBytes: rec.size_bytes,
          transcript: rec.transcript,
          url: `/api/files/${rec.id}`,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    let phoneCommand = null;
    if (m.phone_command_json) {
      try {
        phoneCommand = JSON.parse(m.phone_command_json);
      } catch {
        phoneCommand = null;
      }
    }

    return {
      id: m.id,
      chatId: m.chat_id,
      role: m.role,
      content: m.content,
      modelId: m.model_id,
      attachments,
      phoneCommand,
      status: m.status,
      feedback: m.feedback,
      createdAt: m.created_at,
    };
  });
}

chatRouter.get('/', (req, res) => {
  const db = getDb();
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

  let rows: ChatRecord[];
  if (q) {
    const like = `%${q}%`;
    rows = db
      .prepare(
        `SELECT DISTINCT c.* FROM chats c
         LEFT JOIN messages m ON m.chat_id = c.id
         WHERE c.user_id = ? AND (c.title LIKE ? OR m.content LIKE ?)
         ORDER BY c.is_pinned DESC, c.updated_at DESC`
      )
      .all(req.user!.id, like, like) as unknown as ChatRecord[];
  } else {
    rows = db
      .prepare(
        `SELECT * FROM chats WHERE user_id = ? ORDER BY is_pinned DESC, updated_at DESC`
      )
      .all(req.user!.id) as unknown as ChatRecord[];
  }

  res.json({ chats: rows.map(serializeChat) });
});

chatRouter.post('/', (req, res, next) => {
  try {
    const data = createChatSchema.parse(req.body ?? {});
    const db = getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO chats (id, user_id, title, model_id, persona_id, system_prompt, temperature, max_context_messages, is_pinned, folder_name, share_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, NULL, ?, ?)`
    ).run(
      id,
      req.user!.id,
      data.title ?? 'New Chat',
      data.modelId ?? DEFAULT_MODEL_ID,
      data.personaId ?? 'general',
      data.systemPrompt ?? '',
      data.temperature ?? 0.7,
      data.maxContextMessages ?? 20,
      data.folderName ?? '',
      now,
      now
    );

    const created = db.prepare('SELECT * FROM chats WHERE id = ?').get(id) as unknown as ChatRecord;
    res.status(201).json({ chat: serializeChat(created) });
  } catch (err) {
    next(err);
  }
});

chatRouter.get('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const chat = db
      .prepare('SELECT * FROM chats WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user!.id) as ChatRecord | undefined;

    if (!chat) {
      throw new HttpError(404, 'Chat not found.', 'CHAT_NOT_FOUND');
    }

    const messages = db
      .prepare('SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at ASC')
      .all(chat.id) as unknown as MessageRecord[];

    res.json({
      chat: serializeChat(chat),
      messages: hydrateMessages(messages, req.user!.id),
    });
  } catch (err) {
    next(err);
  }
});

chatRouter.patch('/:id', (req, res, next) => {
  try {
    const data = updateChatSchema.parse(req.body);
    const db = getDb();
    const existing = db
      .prepare('SELECT * FROM chats WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user!.id) as ChatRecord | undefined;

    if (!existing) {
      throw new HttpError(404, 'Chat not found.', 'CHAT_NOT_FOUND');
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE chats
       SET title = ?, is_pinned = ?, folder_name = ?, model_id = ?, persona_id = ?, system_prompt = ?, temperature = ?, max_context_messages = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      data.title ?? existing.title,
      data.isPinned === undefined ? existing.is_pinned : data.isPinned ? 1 : 0,
      data.folderName ?? existing.folder_name ?? '',
      data.modelId ?? existing.model_id,
      data.personaId ?? existing.persona_id,
      data.systemPrompt ?? existing.system_prompt,
      data.temperature ?? existing.temperature,
      data.maxContextMessages ?? existing.max_context_messages,
      now,
      existing.id
    );

    const updated = db.prepare('SELECT * FROM chats WHERE id = ?').get(existing.id) as unknown as ChatRecord;
    res.json({ chat: serializeChat(updated) });
  } catch (err) {
    next(err);
  }
});

chatRouter.delete('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const existing = db
      .prepare('SELECT * FROM chats WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user!.id) as ChatRecord | undefined;

    if (!existing) {
      throw new HttpError(404, 'Chat not found.', 'CHAT_NOT_FOUND');
    }

    const attachments = db
      .prepare('SELECT stored_name FROM attachments WHERE chat_id = ? AND user_id = ?')
      .all(existing.id, req.user!.id) as unknown as Pick<AttachmentRecord, 'stored_name'>[];

    for (const att of attachments) {
      deleteStoredFile(att.stored_name);
    }

    db.prepare('DELETE FROM attachments WHERE chat_id = ? AND user_id = ?').run(
      existing.id,
      req.user!.id
    );
    db.prepare('DELETE FROM chats WHERE id = ?').run(existing.id);

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

chatRouter.post('/:id/share', (req, res, next) => {
  try {
    const db = getDb();
    const chat = db
      .prepare('SELECT * FROM chats WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user!.id) as ChatRecord | undefined;

    if (!chat) {
      throw new HttpError(404, 'Chat not found.', 'CHAT_NOT_FOUND');
    }

    const shareId = chat.share_id || crypto.randomBytes(8).toString('hex');
    db.prepare('UPDATE chats SET share_id = ? WHERE id = ?').run(shareId, chat.id);
    res.json({ shareId });
  } catch (err) {
    next(err);
  }
});

chatRouter.delete('/:id/share', (req, res, next) => {
  try {
    const db = getDb();
    const chat = db
      .prepare('SELECT * FROM chats WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user!.id) as ChatRecord | undefined;

    if (!chat) {
      throw new HttpError(404, 'Chat not found.', 'CHAT_NOT_FOUND');
    }

    db.prepare('UPDATE chats SET share_id = NULL WHERE id = ?').run(chat.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

chatRouter.get('/:id/export', (req, res, next) => {
  try {
    const format = req.query.format === 'json' ? 'json' : 'md';
    const db = getDb();
    const chat = db
      .prepare('SELECT * FROM chats WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user!.id) as ChatRecord | undefined;

    if (!chat) {
      throw new HttpError(404, 'Chat not found.', 'CHAT_NOT_FOUND');
    }

    const messages = db
      .prepare('SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at ASC')
      .all(chat.id) as unknown as MessageRecord[];

    const safeFileName = chat.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'chat';

    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}.json"`);
      res.send(
        JSON.stringify(
          {
            chat: serializeChat(chat),
            messages: hydrateMessages(messages, req.user!.id),
          },
          null,
          2
        )
      );
      return;
    }

    const mdLines = [
      `# ${chat.title}`,
      `- **Model:** ${chat.model_id}`,
      `- **Persona:** ${chat.persona_id}`,
      `- **Exported:** ${new Date().toISOString()}`,
      '',
      '---',
      '',
      ...messages.map((m) => `### ${m.role === 'user' ? 'User' : 'Assistant'}\n\n${m.content}\n`),
    ];

    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}.md"`);
    res.send(mdLines.join('\n'));
  } catch (err) {
    next(err);
  }
});
