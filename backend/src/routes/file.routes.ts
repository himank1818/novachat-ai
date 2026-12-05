import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { env } from '../config/env.js';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { uploadLimiter } from '../middleware/rateLimit.js';
import { saveUploadedFile, transcribeAudioBuffer } from '../services/file.service.js';
import type { AttachmentRecord } from '../types.js';

export const fileRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_FILE_SIZE_BYTES, files: 1 },
});

fileRouter.use(requireAuth);

fileRouter.post('/upload', uploadLimiter, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      throw new HttpError(400, 'No file was provided.');
    }

    const saved = await saveUploadedFile({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
    });

    const db = getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO attachments (id, user_id, chat_id, original_name, stored_name, mime_type, kind, size_bytes, extracted_text, transcript, created_at)
       VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      req.user!.id,
      req.file.originalname.slice(0, 200),
      saved.storedName,
      req.file.mimetype,
      saved.kind,
      req.file.size,
      saved.extractedText,
      saved.transcript,
      now
    );

    res.status(201).json({
      attachment: {
        id,
        originalName: req.file.originalname.slice(0, 200),
        mimeType: req.file.mimetype,
        kind: saved.kind,
        sizeBytes: req.file.size,
        transcript: saved.transcript,
        extractedPreview: saved.extractedText ? saved.extractedText.slice(0, 200) : null,
        url: `/api/files/${id}`,
      },
    });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Unsupported file')) {
      next(new HttpError(400, err.message, 'INVALID_FILE_TYPE'));
      return;
    }
    if (err instanceof Error && err.message.startsWith('File contents do not match')) {
      next(new HttpError(400, err.message, 'INVALID_FILE_CONTENTS'));
      return;
    }
    next(err);
  }
});

fileRouter.post('/transcribe', uploadLimiter, upload.single('audio'), async (req, res, next) => {
  try {
    if (!req.file) {
      throw new HttpError(400, 'No audio file was provided.');
    }

    const result = await transcribeAudioBuffer(
      req.file.buffer,
      req.file.originalname || 'recording.webm',
      req.file.mimetype || 'audio/webm'
    );

    res.json(result);
  } catch (err) {
    next(err);
  }
});

fileRouter.get('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const attachment = db
      .prepare('SELECT * FROM attachments WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user!.id) as AttachmentRecord | undefined;

    if (!attachment) {
      throw new HttpError(404, 'File not found.', 'FILE_NOT_FOUND');
    }

    const safeName = path.basename(attachment.stored_name);
    const fullPath = path.join(env.UPLOAD_DIR, safeName);
    if (!fs.existsSync(fullPath)) {
      throw new HttpError(404, 'Stored file is no longer available.', 'FILE_MISSING');
    }

    res.setHeader('Content-Type', attachment.mime_type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (attachment.mime_type === 'image/svg+xml') {
      res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'");
    }
    res.sendFile(fullPath);
  } catch (err) {
    next(err);
  }
});
