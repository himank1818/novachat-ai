import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { clearAuthCookie, requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { hashPassword, toSafeUser, verifyPassword } from '../services/auth.service.js';
import { deleteStoredFile } from '../services/file.service.js';
import type { AttachmentRecord, ChatRecord, MessageRecord, UserRecord } from '../types.js';

export const accountRouter = Router();

accountRouter.use(requireAuth);

const profileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  defaultInstructions: z.string().max(4000).optional(),
  preferredTheme: z.enum(['light', 'dark', 'system']).optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

const deleteAccountSchema = z.object({
  password: z.string().optional(),
  confirmText: z.string().optional(),
});

accountRouter.patch('/profile', (req, res, next) => {
  try {
    const data = profileSchema.parse(req.body);
    const db = getDb();
    const current = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as unknown as UserRecord;

    const nextName = data.name ?? current.name;
    const nextInstructions = data.defaultInstructions ?? current.default_instructions;
    const nextTheme = data.preferredTheme ?? current.preferred_theme;
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE users
       SET name = ?, default_instructions = ?, preferred_theme = ?, updated_at = ?
       WHERE id = ?`
    ).run(nextName, nextInstructions, nextTheme, now, req.user!.id);

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as unknown as UserRecord;
    res.json({ user: toSafeUser(updated) });
  } catch (err) {
    next(err);
  }
});

accountRouter.post('/change-password', (req, res, next) => {
  try {
    if (req.user!.isGuest) {
      throw new HttpError(400, 'Guest accounts do not have a password. Upgrade to a full account first.');
    }
    const data = changePasswordSchema.parse(req.body);
    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as unknown as UserRecord;

    if (!verifyPassword(data.currentPassword, user.password_hash)) {
      throw new HttpError(401, 'Current password is incorrect.', 'INVALID_CREDENTIALS');
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      hashPassword(data.newPassword),
      now,
      user.id
    );

    res.json({ message: 'Password updated successfully.' });
  } catch (err) {
    next(err);
  }
});

accountRouter.get('/usage', (req, res) => {
  const db = getDb();
  const chatStats = db
    .prepare('SELECT COUNT(*) as totalChats FROM chats WHERE user_id = ?')
    .get(req.user!.id) as { totalChats: number };

  const msgStats = db
    .prepare(
      `SELECT COUNT(*) as totalMessages, COALESCE(SUM(m.tokens_used), 0) as totalTokens
       FROM messages m
       JOIN chats c ON c.id = m.chat_id
       WHERE c.user_id = ?`
    )
    .get(req.user!.id) as { totalMessages: number; totalTokens: number };

  const byModel = db
    .prepare(
      `SELECT COALESCE(m.model_id, 'user') as modelId, COUNT(*) as messages, COALESCE(SUM(m.tokens_used), 0) as tokens
       FROM messages m
       JOIN chats c ON c.id = m.chat_id
       WHERE c.user_id = ? AND m.role = 'assistant'
       GROUP BY m.model_id`
    )
    .all(req.user!.id) as unknown as Array<{ modelId: string; messages: number; tokens: number }>;

  const phoneStats = db
    .prepare('SELECT COUNT(*) as totalCommands FROM phone_commands WHERE user_id = ?')
    .get(req.user!.id) as { totalCommands: number };

  res.json({
    totalChats: chatStats.totalChats,
    totalMessages: msgStats.totalMessages,
    totalTokens: msgStats.totalTokens,
    totalPhoneCommands: phoneStats.totalCommands,
    byModel,
  });
});

accountRouter.get('/export', (req, res) => {
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as unknown as UserRecord;
  const chats = db
    .prepare('SELECT * FROM chats WHERE user_id = ? ORDER BY updated_at DESC')
    .all(req.user!.id) as unknown as ChatRecord[];

  const chatIds = chats.map((c) => c.id);
  const messagesByChat: Record<string, MessageRecord[]> = {};
  for (const chatId of chatIds) {
    messagesByChat[chatId] = db
      .prepare('SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at ASC')
      .all(chatId) as unknown as MessageRecord[];
  }

  const exportPayload = {
    exportedAt: new Date().toISOString(),
    user: toSafeUser(user),
    chats: chats.map((c) => ({
      ...c,
      messages: messagesByChat[c.id] ?? [],
    })),
  };

  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="novachat-account-export.json"');
  res.send(JSON.stringify(exportPayload, null, 2));
});

accountRouter.delete('/', (req, res, next) => {
  try {
    const data = deleteAccountSchema.parse(req.body ?? {});
    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as unknown as UserRecord;

    if (!user.is_guest) {
      if (!data.password || !verifyPassword(data.password, user.password_hash)) {
        throw new HttpError(401, 'Please enter your current password to delete your account.', 'INVALID_CREDENTIALS');
      }
    } else if (data.confirmText !== 'DELETE') {
      throw new HttpError(400, 'Please type DELETE to confirm account removal.');
    }

    const attachments = db
      .prepare('SELECT stored_name FROM attachments WHERE user_id = ?')
      .all(user.id) as unknown as Pick<AttachmentRecord, 'stored_name'>[];

    for (const att of attachments) {
      deleteStoredFile(att.stored_name);
    }

    db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
    clearAuthCookie(res);
    res.json({ ok: true, message: 'Account and all associated data have been permanently deleted.' });
  } catch (err) {
    next(err);
  }
});
