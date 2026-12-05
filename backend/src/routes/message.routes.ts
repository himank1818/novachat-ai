import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { chatLimiter } from '../middleware/rateLimit.js';
import { estimateTokens, generateImageBuffer, streamAssistantReply } from '../services/ai.service.js';
import { buildPhoneCommandReply, resolvePhoneTurn } from '../services/phoneCommand.service.js';
import { extractFirstExternalUrl, fetchUrlSummaryContext } from '../services/urlExtractor.service.js';
import type { AttachmentRecord, ChatRecord, MessageRecord } from '../types.js';
import { hydrateMessages } from './chat.routes.js';
import { retrieveRelevantKnowledge } from './knowledge.routes.js';

export const messageRouter = Router();

messageRouter.use(requireAuth);

const streamSchema = z.object({
  content: z.string().trim().max(20000).default(''),
  attachmentIds: z.array(z.string().uuid()).max(6).default([]),
  modelId: z.string().trim().min(1).max(64).optional(),
  webSearch: z.boolean().optional().default(false),
  generateImage: z.boolean().optional().default(false),
});

const regenerateSchema = z.object({
  modelId: z.string().trim().min(1).max(64).optional(),
});

const feedbackSchema = z.object({
  feedback: z.enum(['up', 'down']).nullable(),
});

const reportSchema = z.object({
  reason: z.enum(['inaccurate', 'harmful', 'off_topic', 'formatting', 'other']),
  details: z.string().trim().max(1000).default(''),
});

function buildAutoTitle(content: string, attachments: AttachmentRecord[]): string {
  const clean = content.replace(/\s+/g, ' ').trim();
  if (clean) {
    return clean.length > 48 ? `${clean.slice(0, 45)}...` : clean;
  }
  if (attachments.length > 0) {
    return `File: ${attachments[0].original_name}`.slice(0, 48);
  }
  return 'New Chat';
}

function sendSse(res: import('express').Response, event: string, data: unknown): void {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

async function runStreamPipeline(params: {
  req: import('express').Request;
  res: import('express').Response;
  chat: ChatRecord;
  userMessage: MessageRecord;
  history: MessageRecord[];
  attachments: AttachmentRecord[];
  modelId: string;
  updatedTitle?: string;
  webSearch?: boolean;
  generateImage?: boolean;
}) {
  const {
    req,
    res,
    chat,
    userMessage,
    history,
    attachments,
    modelId,
    updatedTitle,
    webSearch,
    generateImage,
  } = params;
  const db = getDb();

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const assistantId = crypto.randomUUID();
  const assistantCreatedAt = new Date().toISOString();

  const wantsImage =
    Boolean(generateImage) ||
    /^\/image\b/i.test(userMessage.content) ||
    /\b(generate|create|draw|make|design)\b.{0,35}\b(image|picture|photo|illustration|artwork|sketch|wallpaper|logo)\b/i.test(
      userMessage.content
    ) ||
    /\b(image|picture|photo)\b.{0,20}\b(banao|generate|create|draw)\b/i.test(userMessage.content);

  const phoneResolution = wantsImage
    ? { command: null, statusReply: null }
    : await resolvePhoneTurn(db, req.user!.id, chat.persona_id, userMessage.content);
  const detectedCommand = phoneResolution.command;

  sendSse(res, 'meta', {
    userMessage: hydrateMessages([userMessage], req.user!.id)[0],
    assistantMessageId: assistantId,
    modelId,
    chatTitle: updatedTitle ?? chat.title,
    phoneCommand: detectedCommand,
  });

  const abortController = new AbortController();
  let streamFinished = false;
  res.on('close', () => {
    if (!streamFinished) {
      abortController.abort();
    }
  });

  let accumulated = '';
  try {
    let finalContent = '';
    let finalMode: 'live' | 'mock' = 'live';
    let fallbackReason: string | undefined;
    let tokensUsed = 0;
    let assistantAttachmentIds: string[] = [];
    let hydratedAssistantAttachments: unknown[] = [];

    if (wantsImage) {
      const cleanPrompt = userMessage.content.replace(/^\/image\s*/i, '').trim() || 'A futuristic glowing AI assistant';
      const img = await generateImageBuffer(cleanPrompt);
      const storedName = `${crypto.randomUUID()}${img.ext}`;
      fs.mkdirSync(env.UPLOAD_DIR, { recursive: true });
      fs.writeFileSync(path.join(env.UPLOAD_DIR, storedName), img.buffer);

      const attId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO attachments (id, user_id, chat_id, original_name, stored_name, mime_type, kind, size_bytes, extracted_text, transcript, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'image', ?, ?, NULL, ?)`
      ).run(
        attId,
        req.user!.id,
        chat.id,
        `generated${img.ext}`,
        storedName,
        img.mimeType,
        img.buffer.length,
        `Generated image for "${cleanPrompt}"`,
        assistantCreatedAt
      );

      assistantAttachmentIds = [attId];
      hydratedAssistantAttachments = [
        {
          id: attId,
          originalName: `generated${img.ext}`,
          mimeType: img.mimeType,
          kind: 'image',
          sizeBytes: img.buffer.length,
          transcript: null,
          url: `/api/files/${attId}`,
        },
      ];
      finalContent = img.caption;
      finalMode = img.mode;
      tokensUsed = estimateTokens(cleanPrompt + img.caption);
      accumulated = finalContent;
      sendSse(res, 'chunk', { text: finalContent });
    } else if (phoneResolution.statusReply) {
      finalContent = phoneResolution.statusReply;
      accumulated = finalContent;
      tokensUsed = estimateTokens(finalContent);
      sendSse(res, 'chunk', { text: finalContent });
    } else if (detectedCommand) {
      const quickReply = buildPhoneCommandReply(detectedCommand);
      accumulated = quickReply;
      finalContent = quickReply;
      tokensUsed = estimateTokens(quickReply);
      sendSse(res, 'chunk', { text: quickReply });
    } else {
      const knowledgeSnippet = retrieveRelevantKnowledge(
        db,
        req.user!.id,
        userMessage.content
      );
      const externalUrl = extractFirstExternalUrl(userMessage.content);
      const urlContext = externalUrl ? await fetchUrlSummaryContext(externalUrl) : null;

      const systemParts = [chat.system_prompt];
      if (knowledgeSnippet) {
        systemParts.push(`User Personal Knowledge Base (Long-Term Memory):\n${knowledgeSnippet}`);
      }
      const enrichedPrompt = urlContext
        ? `${userMessage.content}\n\n${urlContext}`
        : userMessage.content || 'Please analyze the attached file(s).';

      const result = await streamAssistantReply({
        modelId,
        personaId: chat.persona_id,
        chatSystemPrompt: systemParts.filter(Boolean).join('\n\n'),
        userDefaultInstructions: req.user!.defaultInstructions,
        temperature: chat.temperature,
        history,
        userPrompt: enrichedPrompt,
        attachments,
        webSearch,
        signal: abortController.signal,
        onToken: (chunk) => {
          accumulated += chunk;
          sendSse(res, 'chunk', { text: chunk });
        },
      });
      finalContent = accumulated || result.content;
      finalMode = result.mode;
      fallbackReason = result.fallbackReason;
      tokensUsed = result.tokensUsed;
    }

    streamFinished = true;
    const finalStatus: 'complete' | 'stopped' = abortController.signal.aborted ? 'stopped' : 'complete';
    const savedText = finalContent || (finalStatus === 'stopped' ? '[Generation stopped]' : '');

    db.prepare(
      `INSERT INTO messages (id, chat_id, role, content, model_id, attachment_ids_json, phone_command_json, tokens_used, status, feedback, created_at)
       VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?, ?, NULL, ?)`
    ).run(
      assistantId,
      chat.id,
      savedText,
      modelId,
      JSON.stringify(assistantAttachmentIds),
      detectedCommand ? JSON.stringify(detectedCommand) : null,
      tokensUsed,
      finalStatus,
      assistantCreatedAt
    );

    db.prepare('UPDATE chats SET updated_at = ? WHERE id = ?').run(
      new Date().toISOString(),
      chat.id
    );

    if (!abortController.signal.aborted) {
      sendSse(res, 'done', {
        messageId: assistantId,
        status: finalStatus,
        mode: finalMode,
        tokensUsed,
        attachments: hydratedAssistantAttachments,
        fallbackReason,
        createdAt: assistantCreatedAt,
      });
    }
  } catch (err) {
    streamFinished = true;
    const errorMsg = err instanceof Error ? err.message : 'Generation failed';
    const savedContent = accumulated || `Error generating response: ${errorMsg}`;
    db.prepare(
      `INSERT INTO messages (id, chat_id, role, content, model_id, attachment_ids_json, phone_command_json, tokens_used, status, feedback, created_at)
       VALUES (?, ?, 'assistant', ?, ?, '[]', NULL, 0, 'error', NULL, ?)`
    ).run(assistantId, chat.id, savedContent, modelId, assistantCreatedAt);

    sendSse(res, 'error', { message: errorMsg, messageId: assistantId });
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
}

messageRouter.post('/chats/:chatId/messages/stream', chatLimiter, async (req, res, next) => {
  try {
    const data = streamSchema.parse(req.body);
    if (!data.content && data.attachmentIds.length === 0) {
      throw new HttpError(400, 'Please enter a message or attach a file.');
    }

    const db = getDb();
    const chatId = String(req.params.chatId);
    const chat = db
      .prepare('SELECT * FROM chats WHERE id = ? AND user_id = ?')
      .get(chatId, req.user!.id) as ChatRecord | undefined;

    if (!chat) {
      throw new HttpError(404, 'Chat not found.', 'CHAT_NOT_FOUND');
    }

    // Verify ownership of attachments and link them to this chat
    const attachments: AttachmentRecord[] = [];
    for (const attId of data.attachmentIds) {
      const att = db
        .prepare('SELECT * FROM attachments WHERE id = ? AND user_id = ?')
        .get(attId, req.user!.id) as AttachmentRecord | undefined;
      if (!att) {
        throw new HttpError(400, 'One or more attachments could not be found.');
      }
      db.prepare('UPDATE attachments SET chat_id = ? WHERE id = ?').run(chat.id, att.id);
      attachments.push(att);
    }

    const historyAll = db
      .prepare('SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at ASC')
      .all(chat.id) as unknown as MessageRecord[];
    const history = historyAll.slice(-chat.max_context_messages);

    const effectiveModelId = data.modelId ?? chat.model_id;
    let nextTitle = chat.title;
    if (chat.title === 'New Chat' && historyAll.length === 0) {
      nextTitle = buildAutoTitle(data.content, attachments);
    }

    const now = new Date().toISOString();
    if (nextTitle !== chat.title || effectiveModelId !== chat.model_id) {
      db.prepare('UPDATE chats SET title = ?, model_id = ?, updated_at = ? WHERE id = ?').run(
        nextTitle,
        effectiveModelId,
        now,
        chat.id
      );
    }

    const userMsgId = crypto.randomUUID();
    const userMsgTokens = estimateTokens(data.content);
    const userMessage: MessageRecord = {
      id: userMsgId,
      chat_id: chat.id,
      role: 'user',
      content: data.content,
      model_id: null,
      attachment_ids_json: JSON.stringify(attachments.map((a) => a.id)),
      phone_command_json: null,
      tokens_used: userMsgTokens,
      status: 'complete',
      feedback: null,
      created_at: now,
    };

    db.prepare(
      `INSERT INTO messages (id, chat_id, role, content, model_id, attachment_ids_json, tokens_used, status, feedback, created_at)
       VALUES (?, ?, 'user', ?, NULL, ?, ?, 'complete', NULL, ?)`
    ).run(userMsgId, chat.id, data.content, userMessage.attachment_ids_json, userMsgTokens, now);

    await runStreamPipeline({
      req,
      res,
      chat,
      userMessage,
      history,
      attachments,
      modelId: effectiveModelId,
      updatedTitle: nextTitle,
      webSearch: data.webSearch,
      generateImage: data.generateImage,
    });
  } catch (err) {
    next(err);
  }
});

messageRouter.post('/chats/:chatId/regenerate', chatLimiter, async (req, res, next) => {
  try {
    const data = regenerateSchema.parse(req.body ?? {});
    const db = getDb();
    const chatId = String(req.params.chatId);
    const chat = db
      .prepare('SELECT * FROM chats WHERE id = ? AND user_id = ?')
      .get(chatId, req.user!.id) as ChatRecord | undefined;

    if (!chat) {
      throw new HttpError(404, 'Chat not found.', 'CHAT_NOT_FOUND');
    }

    const messages = db
      .prepare('SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at ASC')
      .all(chat.id) as unknown as MessageRecord[];

    if (messages.length === 0) {
      throw new HttpError(400, 'Nothing to regenerate yet.');
    }

    const lastMsg = messages[messages.length - 1];
    let targetUserMsg: MessageRecord | undefined;

    if (lastMsg.role === 'assistant') {
      db.prepare('DELETE FROM messages WHERE id = ?').run(lastMsg.id);
      messages.pop();
    }

    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'user') {
        targetUserMsg = messages[i];
        break;
      }
    }

    if (!targetUserMsg) {
      throw new HttpError(400, 'No user prompt found to regenerate from.');
    }

    let attachmentIds: string[] = [];
    try {
      attachmentIds = JSON.parse(targetUserMsg.attachment_ids_json) as string[];
    } catch {
      attachmentIds = [];
    }

    const attachments = attachmentIds
      .map((id) =>
        db
          .prepare('SELECT * FROM attachments WHERE id = ? AND user_id = ?')
          .get(id, req.user!.id) as AttachmentRecord | undefined
      )
      .filter((x): x is AttachmentRecord => Boolean(x));

    const userIndex = messages.findIndex((m) => m.id === targetUserMsg!.id);
    const history = messages.slice(Math.max(0, userIndex - chat.max_context_messages), userIndex);
    const effectiveModelId = data.modelId ?? chat.model_id;

    await runStreamPipeline({
      req,
      res,
      chat,
      userMessage: targetUserMsg,
      history,
      attachments,
      modelId: effectiveModelId,
    });
  } catch (err) {
    next(err);
  }
});

messageRouter.patch('/messages/:messageId/feedback', (req, res, next) => {
  try {
    const { feedback } = feedbackSchema.parse(req.body);
    const db = getDb();

    const row = db
      .prepare(
        `SELECT m.id FROM messages m
         JOIN chats c ON c.id = m.chat_id
         WHERE m.id = ? AND c.user_id = ?`
      )
      .get(req.params.messageId, req.user!.id) as { id: string } | undefined;

    if (!row) {
      throw new HttpError(404, 'Message not found.', 'MESSAGE_NOT_FOUND');
    }

    db.prepare('UPDATE messages SET feedback = ? WHERE id = ?').run(feedback, row.id);
    res.json({ ok: true, feedback });
  } catch (err) {
    next(err);
  }
});

messageRouter.post('/messages/:messageId/report', (req, res, next) => {
  try {
    const data = reportSchema.parse(req.body);
    const db = getDb();

    const row = db
      .prepare(
        `SELECT m.id, m.chat_id FROM messages m
         JOIN chats c ON c.id = m.chat_id
         WHERE m.id = ? AND c.user_id = ?`
      )
      .get(req.params.messageId, req.user!.id) as { id: string; chat_id: string } | undefined;

    if (!row) {
      throw new HttpError(404, 'Message not found.', 'MESSAGE_NOT_FOUND');
    }

    const reportId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO reports (id, user_id, message_id, chat_id, reason, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      reportId,
      req.user!.id,
      row.id,
      row.chat_id,
      data.reason,
      data.details,
      new Date().toISOString()
    );

    res.status(201).json({ ok: true, reportId });
  } catch (err) {
    next(err);
  }
});

const editStreamSchema = z.object({
  content: z.string().trim().min(1).max(20000),
  modelId: z.string().trim().min(1).max(64).optional(),
  webSearch: z.boolean().optional().default(false),
});

messageRouter.post('/chats/:chatId/messages/:messageId/edit-stream', chatLimiter, async (req, res, next) => {
  try {
    const data = editStreamSchema.parse(req.body);
    const db = getDb();
    const chatId = String(req.params.chatId);
    const messageId = String(req.params.messageId);

    const chat = db
      .prepare('SELECT * FROM chats WHERE id = ? AND user_id = ?')
      .get(chatId, req.user!.id) as ChatRecord | undefined;
    if (!chat) throw new HttpError(404, 'Chat not found.', 'CHAT_NOT_FOUND');

    const allMessages = db
      .prepare('SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at ASC')
      .all(chat.id) as unknown as MessageRecord[];

    const idx = allMessages.findIndex((m) => m.id === messageId && m.role === 'user');
    if (idx === -1) throw new HttpError(404, 'User message not found.');

    const targetMsg = allMessages[idx];
    const toDelete = allMessages.slice(idx + 1);
    for (const del of toDelete) {
      db.prepare('DELETE FROM messages WHERE id = ?').run(del.id);
    }

    db.prepare('UPDATE messages SET content = ?, tokens_used = ? WHERE id = ?').run(
      data.content,
      estimateTokens(data.content),
      targetMsg.id
    );

    const updatedUserMsg: MessageRecord = { ...targetMsg, content: data.content };
    const history = allMessages.slice(Math.max(0, idx - chat.max_context_messages), idx);

    let attachmentIds: string[] = [];
    try {
      attachmentIds = JSON.parse(targetMsg.attachment_ids_json) as string[];
    } catch {
      attachmentIds = [];
    }
    const attachments = attachmentIds
      .map((id) =>
        db
          .prepare('SELECT * FROM attachments WHERE id = ? AND user_id = ?')
          .get(id, req.user!.id) as AttachmentRecord | undefined
      )
      .filter((x): x is AttachmentRecord => Boolean(x));

    await runStreamPipeline({
      req,
      res,
      chat,
      userMessage: updatedUserMsg,
      history,
      attachments,
      modelId: data.modelId ?? chat.model_id,
      webSearch: data.webSearch,
    });
  } catch (err) {
    next(err);
  }
});

const compareSchema = z.object({
  content: z.string().trim().min(1).max(10000),
  modelIds: z.array(z.string().trim().min(1).max(64)).min(2).max(2),
});

messageRouter.post('/compare', chatLimiter, async (req, res, next) => {
  try {
    const data = compareSchema.parse(req.body);
    const db = getDb();
    const knowledgeSnippet = retrieveRelevantKnowledge(db, req.user!.id, data.content);

    const results = await Promise.all(
      data.modelIds.map(async (modelId) => {
        const t0 = Date.now();
        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), 16000);
        let text = '';
        try {
          const out = await streamAssistantReply({
            modelId,
            personaId: 'general',
            chatSystemPrompt: knowledgeSnippet ? `Knowledge:\n${knowledgeSnippet}` : '',
            userDefaultInstructions: req.user!.defaultInstructions,
            temperature: 0.7,
            history: [],
            userPrompt: data.content,
            attachments: [],
            signal: abort.signal,
            onToken: (c) => {
              text += c;
            },
          });
          return {
            modelId,
            content: text || out.content,
            mode: out.mode,
            durationMs: Date.now() - t0,
          };
        } finally {
          clearTimeout(timer);
        }
      })
    );

    res.json({ results });
  } catch (err) {
    next(err);
  }
});
