import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { accountRouter } from './routes/account.routes.js';
import { authRouter } from './routes/auth.routes.js';
import { automationRouter } from './routes/automation.routes.js';
import { chatRouter } from './routes/chat.routes.js';
import { fileRouter } from './routes/file.routes.js';
import { knowledgeRouter } from './routes/knowledge.routes.js';
import { messageRouter } from './routes/message.routes.js';
import { phoneRouter } from './routes/phone.routes.js';
import { promptRouter } from './routes/prompt.routes.js';
import { systemRouter } from './routes/system.routes.js';

function isAllowedOrigin(origin: string | undefined, requestHost?: string): boolean {
  if (!origin) return true;
  const configuredOrigins = env.CORS_ORIGIN.split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (configuredOrigins.includes(origin)) return true;
  if (process.env.RENDER_EXTERNAL_URL && origin === process.env.RENDER_EXTERNAL_URL) return true;
  if (requestHost) {
    try {
      if (new URL(origin).host === requestHost) return true;
    } catch {
      // Ignore malformed Origin header
    }
  }
  if (env.NODE_ENV !== 'production') {
    if (
      /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/i.test(
        origin
      )
    ) {
      return true;
    }
  }
  return false;
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false,
    })
  );

  app.use(
    cors((req, callback) => {
      const origin = req.header('Origin') ?? undefined;
      if (isAllowedOrigin(origin, req.get('host'))) {
        callback(null, { origin: true, credentials: true });
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.use('/api/system', systemRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/account', accountRouter);
  app.use('/api/chats', chatRouter);
  app.use('/api/files', fileRouter);
  app.use('/api/phone', phoneRouter);
  app.use('/api/prompts', promptRouter);
  app.use('/api/knowledge', knowledgeRouter);
  app.use('/api/automations', automationRouter);
  app.use('/api', messageRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.', code: 'NOT_FOUND' });
  });

  const frontendDist = path.resolve(env.BACKEND_ROOT, '../frontend/dist');
  if (env.NODE_ENV === 'production' && fs.existsSync(path.join(frontendDist, 'index.html'))) {
    app.use(express.static(frontendDist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  } else {
    app.use((_req, res) => {
      res.status(404).json({ error: 'API endpoint not found.', code: 'NOT_FOUND' });
    });
  }

  app.use(errorHandler);
  return app;
}
