import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { getDb } from '../db/database.js';
import { AUTH_COOKIE_NAME, toSafeUser, verifyAuthToken } from '../services/auth.service.js';
import type { SafeUser, UserRecord } from '../types.js';

declare global {
  namespace Express {
    interface Request {
      user?: SafeUser;
    }
  }
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE,
    maxAge: 1000 * 60 * 60 * 24 * 7,
    path: '/',
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE,
    path: '/',
  });
}

function resolveUserFromRequest(req: Request): SafeUser | null {
  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME] as string | undefined;
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  const token = cookieToken || bearerToken;

  if (!token) return null;
  const payload = verifyAuthToken(token);
  if (!payload) return null;

  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub) as
    | UserRecord
    | undefined;
  if (!row) return null;
  return toSafeUser(row);
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const user = resolveUserFromRequest(req);
  if (!user) {
    res.status(401).json({
      error: 'Authentication required. Please sign in or continue as a guest.',
      code: 'AUTH_REQUIRED',
    });
    return;
  }
  req.user = user;
  next();
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  req.user = resolveUserFromRequest(req) ?? undefined;
  next();
}
