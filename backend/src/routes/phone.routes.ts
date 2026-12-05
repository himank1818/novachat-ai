import crypto from 'node:crypto';
import os from 'node:os';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { hashToken } from '../services/auth.service.js';

export const phoneRouter = Router();

function getLanIPv4(): string {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    if (/loopback|vethernet|wsl|virtual/i.test(name)) continue;
    for (const net of nets[name] ?? []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return 'localhost';
}

interface PairedDeviceRow {
  id: string;
  user_id: string;
  device_name: string;
  platform: string;
  token_hash: string;
  telemetry_json: string | null;
  last_seen_at: string | null;
  created_at: string;
}

function resolveDeviceFromHeader(deviceToken: string | undefined): PairedDeviceRow | null {
  if (!deviceToken) return null;
  const db = getDb();
  const tokenHash = hashToken(deviceToken.trim());
  const row = db
    .prepare('SELECT * FROM paired_devices WHERE token_hash = ?')
    .get(tokenHash) as unknown as PairedDeviceRow | undefined;
  return row ?? null;
}

const pairExchangeSchema = z.object({
  code: z.string().trim().min(4).max(12),
  deviceName: z.string().trim().min(1).max(80).default('My Android Phone'),
  platform: z.enum(['android', 'ios']).default('android'),
});

const queueCommandSchema = z.object({
  deviceId: z.string().uuid().optional(),
  chatId: z.string().uuid().optional(),
  messageId: z.string().uuid().optional(),
  action: z.enum([
    'make_call',
    'send_sms',
    'send_whatsapp',
    'open_app',
    'set_alarm',
    'set_timer',
    'open_maps',
    'toggle_setting',
    'search_web',
    'notify',
    'routine',
  ]),
  params: z.record(z.union([z.string(), z.number()])),
  steps: z
    .array(
      z.object({
        action: z.enum([
          'make_call',
          'send_sms',
          'send_whatsapp',
          'open_app',
          'set_alarm',
          'set_timer',
          'open_maps',
          'toggle_setting',
          'search_web',
        ]),
        params: z.record(z.union([z.string(), z.number()])),
      })
    )
    .optional(),
});

const telemetrySchema = z.object({
  batteryPct: z.number().min(0).max(100).optional(),
  isCharging: z.boolean().optional(),
  notifications: z
    .array(
      z.object({
        title: z.string().max(120).optional(),
        content: z.string().max(240).optional(),
      })
    )
    .max(10)
    .optional(),
});

const contactSchema = z.object({
  name: z.string().trim().min(1).max(60),
  alias: z.string().trim().max(40).default(''),
  phoneNumber: z.string().trim().min(4).max(24),
});

const routineSchema = z.object({
  name: z.string().trim().min(2).max(60),
  triggerPhrase: z.string().trim().min(2).max(80),
  actions: z
    .array(
      z.object({
        action: z.enum([
          'make_call',
          'send_sms',
          'send_whatsapp',
          'open_app',
          'set_alarm',
          'set_timer',
          'open_maps',
          'toggle_setting',
        ]),
        params: z.record(z.union([z.string(), z.number()])),
      })
    )
    .min(1)
    .max(8),
});

const ackSchema = z.object({
  status: z.enum(['completed', 'failed']),
  resultMessage: z.string().max(400).default(''),
});

// Public pairing exchange endpoint used by Termux / MacroDroid / Android companion
phoneRouter.post('/pair', (req, res, next) => {
  try {
    const data = pairExchangeSchema.parse(req.body);
    const db = getDb();
    const nowIso = new Date().toISOString();

    const codeRow = db
      .prepare(
        `SELECT * FROM pairing_codes
         WHERE code = ? AND used_at IS NULL AND expires_at > ?
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(data.code.toUpperCase(), nowIso) as
      | { id: string; user_id: string }
      | undefined;

    if (!codeRow) {
      throw new HttpError(400, 'Invalid or expired pairing code.', 'INVALID_PAIR_CODE');
    }

    const rawDeviceToken = `nvc_dev_${crypto.randomBytes(24).toString('hex')}`;
    const tokenHash = hashToken(rawDeviceToken);
    const deviceId = crypto.randomUUID();

    db.prepare(
      `INSERT INTO paired_devices (id, user_id, device_name, platform, token_hash, last_seen_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(deviceId, codeRow.user_id, data.deviceName, data.platform, tokenHash, nowIso, nowIso);

    db.prepare('UPDATE pairing_codes SET used_at = ? WHERE id = ?').run(nowIso, codeRow.id);

    res.status(201).json({
      deviceId,
      deviceName: data.deviceName,
      deviceToken: rawDeviceToken,
    });
  } catch (err) {
    next(err);
  }
});

// Android Bridge polls pending commands using X-Device-Token
phoneRouter.get('/poll', (req, res, next) => {
  try {
    const token = req.header('x-device-token');
    const device = resolveDeviceFromHeader(token);
    if (!device) {
      throw new HttpError(401, 'Invalid or missing X-Device-Token.', 'DEVICE_AUTH_REQUIRED');
    }

    const db = getDb();
    const now = new Date().toISOString();
    db.prepare('UPDATE paired_devices SET last_seen_at = ? WHERE id = ?').run(now, device.id);

    const pending = db
      .prepare(
        `SELECT id, action, payload_json, created_at FROM phone_commands
         WHERE user_id = ? AND status = 'pending' AND (device_id IS NULL OR device_id = ?)
         ORDER BY created_at ASC LIMIT 10`
      )
      .all(device.user_id, device.id) as unknown as Array<{
      id: string;
      action: string;
      payload_json: string;
      created_at: string;
    }>;

    for (const cmd of pending) {
      db.prepare('UPDATE phone_commands SET status = ?, device_id = ?, updated_at = ? WHERE id = ?').run(
        'dispatched',
        device.id,
        now,
        cmd.id
      );
    }

    res.json({
      commands: pending.map((c) => ({
        id: c.id,
        action: c.action,
        params: JSON.parse(c.payload_json),
        createdAt: c.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// Android Bridge reports command completion/failure
phoneRouter.post('/commands/:id/ack', (req, res, next) => {
  try {
    const token = req.header('x-device-token');
    const device = resolveDeviceFromHeader(token);
    if (!device) {
      throw new HttpError(401, 'Invalid or missing X-Device-Token.', 'DEVICE_AUTH_REQUIRED');
    }

    const data = ackSchema.parse(req.body ?? {});
    const db = getDb();
    const now = new Date().toISOString();

    const updated = db
      .prepare(
        `UPDATE phone_commands
         SET status = ?, result_message = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(data.status, data.resultMessage, now, String(req.params.id), device.user_id);

    if (updated.changes === 0) {
      throw new HttpError(404, 'Command not found.');
    }

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Android Bridge pushes battery & notification telemetry
phoneRouter.post('/telemetry', (req, res, next) => {
  try {
    const token = req.header('x-device-token');
    const device = resolveDeviceFromHeader(token);
    if (!device) {
      throw new HttpError(401, 'Invalid or missing X-Device-Token.', 'DEVICE_AUTH_REQUIRED');
    }

    const data = telemetrySchema.parse(req.body ?? {});
    const db = getDb();
    const now = new Date().toISOString();
    db.prepare('UPDATE paired_devices SET telemetry_json = ?, last_seen_at = ? WHERE id = ?').run(
      JSON.stringify(data),
      now,
      device.id
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Authenticated User routes below
phoneRouter.use(requireAuth);

function ensureDefaultRoutines(userId: string) {
  const db = getDb();
  const countRow = db
    .prepare('SELECT COUNT(*) as cnt FROM phone_routines WHERE user_id = ?')
    .get(userId) as { cnt: number };
  if (countRow.cnt > 0) return;

  const now = new Date().toISOString();
  const defaults = [
    {
      name: 'Good Night',
      trigger: 'good night',
      actions: [
        { action: 'set_alarm', params: { hour: 7, minute: 0, label: 'Morning Alarm' } },
        { action: 'toggle_setting', params: { setting: 'flashlight', value: 'off' } },
        { action: 'toggle_setting', params: { setting: 'dnd', value: 'on' } },
      ],
    },
    {
      name: 'Morning Briefing',
      trigger: 'morning mode',
      actions: [
        { action: 'toggle_setting', params: { setting: 'wifi', value: 'on' } },
        { action: 'toggle_setting', params: { setting: 'dnd', value: 'off' } },
        { action: 'open_app', params: { appName: 'YouTube', packageName: 'com.google.android.youtube' } },
      ],
    },
  ];
  for (const r of defaults) {
    db.prepare(
      `INSERT INTO phone_routines (id, user_id, name, trigger_phrase, actions_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(crypto.randomUUID(), userId, r.name, r.trigger, JSON.stringify(r.actions), now);
  }
}

phoneRouter.get('/info', (req, res) => {
  const db = getDb();
  const lanIp = getLanIPv4();
  const devices = db
    .prepare(
      `SELECT id, device_name, platform, telemetry_json, last_seen_at, created_at
       FROM paired_devices WHERE user_id = ? ORDER BY created_at DESC`
    )
    .all(req.user!.id) as unknown as Array<{
    id: string;
    device_name: string;
    platform: string;
    telemetry_json: string | null;
    last_seen_at: string | null;
    created_at: string;
  }>;

  res.json({
    lanIp,
    webUrl: `http://${lanIp}:5173`,
    apiUrl: `http://${lanIp}:${env.PORT}`,
    devices: devices.map((d) => ({
      id: d.id,
      deviceName: d.device_name,
      platform: d.platform,
      telemetry: d.telemetry_json ? JSON.parse(d.telemetry_json) : null,
      lastSeenAt: d.last_seen_at,
      createdAt: d.created_at,
    })),
  });
});

phoneRouter.post('/pair-code', (req, res) => {
  const db = getDb();
  const code = String(crypto.randomInt(100000, 999999));
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 10 * 60_000).toISOString();

  db.prepare(
    `INSERT INTO pairing_codes (id, user_id, code, expires_at, used_at, created_at)
     VALUES (?, ?, ?, ?, NULL, ?)`
  ).run(crypto.randomUUID(), req.user!.id, code, expiresAt, now.toISOString());

  res.status(201).json({ code, expiresAt });
});

phoneRouter.delete('/devices/:id', (req, res, next) => {
  try {
    const db = getDb();
    const resDel = db
      .prepare('DELETE FROM paired_devices WHERE id = ? AND user_id = ?')
      .run(String(req.params.id), req.user!.id);
    if (resDel.changes === 0) {
      throw new HttpError(404, 'Device not found.');
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

phoneRouter.post('/commands', (req, res, next) => {
  try {
    const data = queueCommandSchema.parse(req.body);
    const db = getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const storedPayload =
      data.action === 'routine' && data.steps
        ? { ...data.params, steps: data.steps }
        : data.params;

    db.prepare(
      `INSERT INTO phone_commands (id, user_id, device_id, chat_id, message_id, action, payload_json, status, result_message, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', NULL, ?, ?)`
    ).run(
      id,
      req.user!.id,
      data.deviceId ?? null,
      data.chatId ?? null,
      data.messageId ?? null,
      data.action,
      JSON.stringify(storedPayload),
      now,
      now
    );

    res.status(201).json({
      command: {
        id,
        action: data.action,
        params: data.params,
        status: 'pending',
        createdAt: now,
      },
    });
  } catch (err) {
    next(err);
  }
});

phoneRouter.get('/commands/:id', (req, res, next) => {
  try {
    const db = getDb();
    const row = db
      .prepare(
        `SELECT id, action, payload_json, status, result_message, created_at, updated_at
         FROM phone_commands WHERE id = ? AND user_id = ?`
      )
      .get(String(req.params.id), req.user!.id) as
      | {
          id: string;
          action: string;
          payload_json: string;
          status: string;
          result_message: string | null;
          created_at: string;
          updated_at: string;
        }
      | undefined;

    if (!row) throw new HttpError(404, 'Command not found.');
    res.json({
      command: {
        id: row.id,
        action: row.action,
        params: JSON.parse(row.payload_json),
        status: row.status,
        resultMessage: row.result_message,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      },
    });
  } catch (err) {
    next(err);
  }
});

phoneRouter.get('/contacts', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT id, name, alias, phone_number, created_at FROM phone_contacts WHERE user_id = ? ORDER BY name ASC')
    .all(req.user!.id) as unknown as Array<{
    id: string;
    name: string;
    alias: string;
    phone_number: string;
    created_at: string;
  }>;
  res.json({
    contacts: rows.map((r) => ({
      id: r.id,
      name: r.name,
      alias: r.alias,
      phoneNumber: r.phone_number,
      createdAt: r.created_at,
    })),
  });
});

phoneRouter.post('/contacts', (req, res, next) => {
  try {
    const data = contactSchema.parse(req.body);
    const db = getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO phone_contacts (id, user_id, name, alias, phone_number, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, req.user!.id, data.name, data.alias, data.phoneNumber, now);

    res.status(201).json({
      contact: { id, name: data.name, alias: data.alias, phoneNumber: data.phoneNumber, createdAt: now },
    });
  } catch (err) {
    next(err);
  }
});

phoneRouter.delete('/contacts/:id', (req, res, next) => {
  try {
    const db = getDb();
    const del = db
      .prepare('DELETE FROM phone_contacts WHERE id = ? AND user_id = ?')
      .run(String(req.params.id), req.user!.id);
    if (del.changes === 0) throw new HttpError(404, 'Contact not found.');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

phoneRouter.get('/routines', (req, res) => {
  ensureDefaultRoutines(req.user!.id);
  const db = getDb();
  const rows = db
    .prepare('SELECT id, name, trigger_phrase, actions_json, created_at FROM phone_routines WHERE user_id = ? ORDER BY created_at ASC')
    .all(req.user!.id) as unknown as Array<{
    id: string;
    name: string;
    trigger_phrase: string;
    actions_json: string;
    created_at: string;
  }>;
  res.json({
    routines: rows.map((r) => ({
      id: r.id,
      name: r.name,
      triggerPhrase: r.trigger_phrase,
      actions: JSON.parse(r.actions_json),
      createdAt: r.created_at,
    })),
  });
});

phoneRouter.post('/routines', (req, res, next) => {
  try {
    const data = routineSchema.parse(req.body);
    const db = getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO phone_routines (id, user_id, name, trigger_phrase, actions_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, req.user!.id, data.name, data.triggerPhrase, JSON.stringify(data.actions), now);

    res.status(201).json({
      routine: {
        id,
        name: data.name,
        triggerPhrase: data.triggerPhrase,
        actions: data.actions,
        createdAt: now,
      },
    });
  } catch (err) {
    next(err);
  }
});

phoneRouter.delete('/routines/:id', (req, res, next) => {
  try {
    const db = getDb();
    const del = db
      .prepare('DELETE FROM phone_routines WHERE id = ? AND user_id = ?')
      .run(String(req.params.id), req.user!.id);
    if (del.changes === 0) throw new HttpError(404, 'Routine not found.');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

phoneRouter.get('/commands', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, action, payload_json, status, result_message, created_at, updated_at
       FROM phone_commands WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`
    )
    .all(req.user!.id) as unknown as Array<{
    id: string;
    action: string;
    payload_json: string;
    status: string;
    result_message: string | null;
    created_at: string;
    updated_at: string;
  }>;

  res.json({
    commands: rows.map((r) => ({
      id: r.id,
      action: r.action,
      params: JSON.parse(r.payload_json),
      status: r.status,
      resultMessage: r.result_message,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  });
});
