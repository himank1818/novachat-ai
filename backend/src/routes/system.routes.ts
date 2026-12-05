import { Router } from 'express';
import { env } from '../config/env.js';
import { serializeModelsWithAvailability } from '../config/models.js';
import { PERSONA_PRESETS } from '../config/personas.js';
import { getDb } from '../db/database.js';
import { HttpError } from '../middleware/errorHandler.js';
import type { ChatRecord, MessageRecord } from '../types.js';

export const systemRouter = Router();

systemRouter.get('/health', (_req, res) => {
  res.json({
    ok: true,
    aiMode: env.AI_MODE,
    providers: {
      openai: env.hasOpenAI && env.AI_MODE !== 'mock',
      gemini: env.hasGemini && env.AI_MODE !== 'mock',
      mockAvailable: true,
    },
  });
});

systemRouter.get('/models', (_req, res) => {
  res.json({
    models: serializeModelsWithAvailability(),
    anyLiveConfigured:
      env.AI_MODE !== 'mock' && (env.hasOpenAI || env.hasGemini),
  });
});

systemRouter.get('/personas', (_req, res) => {
  res.json({ personas: PERSONA_PRESETS });
});

systemRouter.get('/share/:shareId', (req, res, next) => {
  try {
    const db = getDb();
    const chat = db
      .prepare('SELECT * FROM chats WHERE share_id = ?')
      .get(req.params.shareId) as ChatRecord | undefined;

    if (!chat) {
      throw new HttpError(404, 'Shared conversation not found or link was revoked.', 'SHARE_NOT_FOUND');
    }

    const messages = db
      .prepare('SELECT id, role, content, model_id, status, created_at FROM messages WHERE chat_id = ? ORDER BY created_at ASC')
      .all(chat.id) as unknown as Array<Pick<MessageRecord, 'id' | 'role' | 'content' | 'model_id' | 'status' | 'created_at'>>;

    res.json({
      chat: {
        title: chat.title,
        modelId: chat.model_id,
        personaId: chat.persona_id,
        updatedAt: chat.updated_at,
      },
      messages: messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        modelId: m.model_id,
        status: m.status,
        createdAt: m.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});
