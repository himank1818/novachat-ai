import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { executeAutomation, type AutomationRow } from '../services/scheduler.service.js';

export const automationRouter = Router();
automationRouter.use(requireAuth);

const createSchema = z.object({
  title: z.string().trim().min(2).max(80),
  prompt: z.string().trim().min(3).max(2000),
  timeHhmm: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM 24-hour format'),
  repeatDaily: z.boolean().default(true),
  sendToPhone: z.boolean().default(true),
});

const patchSchema = z.object({
  enabled: z.boolean().optional(),
  timeHhmm: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  sendToPhone: z.boolean().optional(),
});

function serialize(r: AutomationRow) {
  return {
    id: r.id,
    title: r.title,
    prompt: r.prompt,
    timeHhmm: r.time_hhmm,
    repeatDaily: Boolean(r.repeat_daily),
    sendToPhone: Boolean(r.send_to_phone),
    enabled: Boolean(r.enabled),
    lastRunDate: r.last_run_date,
    lastOutput: r.last_output,
    createdAt: r.created_at,
  };
}

automationRouter.get('/', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM automations WHERE user_id = ? ORDER BY time_hhmm ASC')
    .all(req.user!.id) as unknown as AutomationRow[];

  res.json({ automations: rows.map(serialize) });
});

automationRouter.post('/', (req, res, next) => {
  try {
    const data = createSchema.parse(req.body);
    const db = getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO automations (id, user_id, title, prompt, time_hhmm, repeat_daily, send_to_phone, enabled, last_run_date, last_output, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, NULL, NULL, ?)`
    ).run(
      id,
      req.user!.id,
      data.title,
      data.prompt,
      data.timeHhmm,
      data.repeatDaily ? 1 : 0,
      data.sendToPhone ? 1 : 0,
      now
    );

    const created = db.prepare('SELECT * FROM automations WHERE id = ?').get(id) as unknown as AutomationRow;
    res.status(201).json({ automation: serialize(created) });
  } catch (err) {
    next(err);
  }
});

automationRouter.patch('/:id', (req, res, next) => {
  try {
    const data = patchSchema.parse(req.body);
    const db = getDb();
    const existing = db
      .prepare('SELECT * FROM automations WHERE id = ? AND user_id = ?')
      .get(String(req.params.id), req.user!.id) as unknown as AutomationRow | undefined;

    if (!existing) throw new HttpError(404, 'Automation not found.');

    db.prepare(
      `UPDATE automations
       SET enabled = ?, time_hhmm = ?, send_to_phone = ?
       WHERE id = ?`
    ).run(
      data.enabled === undefined ? existing.enabled : data.enabled ? 1 : 0,
      data.timeHhmm ?? existing.time_hhmm,
      data.sendToPhone === undefined ? existing.send_to_phone : data.sendToPhone ? 1 : 0,
      existing.id
    );

    const updated = db.prepare('SELECT * FROM automations WHERE id = ?').get(existing.id) as unknown as AutomationRow;
    res.json({ automation: serialize(updated) });
  } catch (err) {
    next(err);
  }
});

automationRouter.post('/:id/run', async (req, res, next) => {
  try {
    const db = getDb();
    const row = db
      .prepare('SELECT * FROM automations WHERE id = ? AND user_id = ?')
      .get(String(req.params.id), req.user!.id) as unknown as AutomationRow | undefined;

    if (!row) throw new HttpError(404, 'Automation not found.');
    const output = await executeAutomation(row);
    const updated = db.prepare('SELECT * FROM automations WHERE id = ?').get(row.id) as unknown as AutomationRow;
    res.json({ output, automation: serialize(updated) });
  } catch (err) {
    next(err);
  }
});

automationRouter.delete('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const del = db
      .prepare('DELETE FROM automations WHERE id = ? AND user_id = ?')
      .run(String(req.params.id), req.user!.id);
    if (del.changes === 0) throw new HttpError(404, 'Automation not found.');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
