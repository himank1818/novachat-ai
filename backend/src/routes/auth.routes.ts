import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { getDb } from '../db/database.js';
import { clearAuthCookie, optionalAuth, requireAuth, setAuthCookie } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { authLimiter } from '../middleware/rateLimit.js';
import {
  hashPassword,
  hashToken,
  signAuthToken,
  toSafeUser,
  verifyPassword,
} from '../services/auth.service.js';
import type { UserRecord } from '../types.js';

export const authRouter = Router();

const signupSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Please enter a valid email address').toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

const forgotSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address').toLowerCase(),
});

const resetSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  token: z.string().trim().min(6, 'Reset code is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
});

authRouter.get('/me', optionalAuth, (req, res) => {
  res.json({ user: req.user ?? null });
});

authRouter.post('/signup', authLimiter, (req, res, next) => {
  try {
    const data = signupSchema.parse(req.body);
    const db = getDb();

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(data.email);
    if (existing) {
      throw new HttpError(409, 'An account with this email already exists.', 'EMAIL_EXISTS');
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const passwordHash = hashPassword(data.password);

    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, is_guest, default_instructions, preferred_theme, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0, '', 'system', ?, ?)`
    ).run(id, data.name, data.email, passwordHash, now, now);

    const created = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as UserRecord;
    const token = signAuthToken({ sub: id, isGuest: false });
    setAuthCookie(res, token);

    res.status(201).json({ user: toSafeUser(created) });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', authLimiter, (req, res, next) => {
  try {
    const data = loginSchema.parse(req.body);
    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(data.email) as
      | UserRecord
      | undefined;

    if (!user || user.is_guest || !verifyPassword(data.password, user.password_hash)) {
      throw new HttpError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    }

    const token = signAuthToken({ sub: user.id, isGuest: false });
    setAuthCookie(res, token);
    res.json({ user: toSafeUser(user) });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/guest', authLimiter, (req, res, next) => {
  try {
    const db = getDb();
    const id = crypto.randomUUID();
    const shortId = id.slice(0, 6);
    const now = new Date().toISOString();
    const guestEmail = `guest-${id}@guest.novachat.local`;
    const randomPassHash = hashPassword(crypto.randomBytes(24).toString('hex'));

    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, is_guest, default_instructions, preferred_theme, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, '', 'system', ?, ?)`
    ).run(id, `Guest ${shortId}`, guestEmail, randomPassHash, now, now);

    const created = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as UserRecord;
    const token = signAuthToken({ sub: id, isGuest: true });
    setAuthCookie(res, token);

    res.status(201).json({ user: toSafeUser(created) });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/upgrade-guest', requireAuth, authLimiter, (req, res, next) => {
  try {
    if (!req.user?.isGuest) {
      throw new HttpError(400, 'Only guest accounts can be upgraded.', 'NOT_GUEST');
    }
    const data = signupSchema.parse(req.body);
    const db = getDb();

    const conflict = db
      .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
      .get(data.email, req.user.id);
    if (conflict) {
      throw new HttpError(409, 'An account with this email already exists.', 'EMAIL_EXISTS');
    }

    const now = new Date().toISOString();
    const passwordHash = hashPassword(data.password);
    db.prepare(
      `UPDATE users
       SET name = ?, email = ?, password_hash = ?, is_guest = 0, updated_at = ?
       WHERE id = ?`
    ).run(data.name, data.email, passwordHash, now, req.user.id);

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id) as unknown as UserRecord;
    const token = signAuthToken({ sub: updated.id, isGuest: false });
    setAuthCookie(res, token);

    res.json({ user: toSafeUser(updated) });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

authRouter.post('/forgot-password', authLimiter, (req, res, next) => {
  try {
    const { email } = forgotSchema.parse(req.body);
    const db = getDb();
    const user = db
      .prepare('SELECT * FROM users WHERE email = ? AND is_guest = 0')
      .get(email) as UserRecord | undefined;

    let devResetCode: string | undefined;

    if (user) {
      const rawCode = crypto.randomBytes(4).toString('hex').toUpperCase();
      const tokenHash = hashToken(rawCode);
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();

      db.prepare(
        `INSERT INTO password_resets (id, user_id, token_hash, expires_at, used_at, created_at)
         VALUES (?, ?, ?, ?, NULL, ?)`
      ).run(crypto.randomUUID(), user.id, tokenHash, expiresAt, now.toISOString());

      console.info(`[Password Reset] Code for ${email}: ${rawCode} (expires ${expiresAt})`);
      if (env.NODE_ENV !== 'production') {
        devResetCode = rawCode;
      }
    }

    res.json({
      message: 'If an account exists for that email, a password reset code has been generated.',
      ...(devResetCode ? { devResetCode } : {}),
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/reset-password', authLimiter, (req, res, next) => {
  try {
    const data = resetSchema.parse(req.body);
    const db = getDb();
    const user = db
      .prepare('SELECT * FROM users WHERE email = ? AND is_guest = 0')
      .get(data.email) as UserRecord | undefined;

    if (!user) {
      throw new HttpError(400, 'Invalid or expired reset code.', 'INVALID_RESET_TOKEN');
    }

    const tokenHash = hashToken(data.token.toUpperCase());
    const nowIso = new Date().toISOString();
    const resetRow = db
      .prepare(
        `SELECT * FROM password_resets
         WHERE user_id = ? AND token_hash = ? AND used_at IS NULL AND expires_at > ?
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(user.id, tokenHash, nowIso) as { id: string } | undefined;

    if (!resetRow) {
      throw new HttpError(400, 'Invalid or expired reset code.', 'INVALID_RESET_TOKEN');
    }

    const newHash = hashPassword(data.newPassword);
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      newHash,
      nowIso,
      user.id
    );
    db.prepare('UPDATE password_resets SET used_at = ? WHERE id = ?').run(nowIso, resetRow.id);

    res.json({ message: 'Password updated successfully. You can now sign in.' });
  } catch (err) {
    next(err);
  }
});
