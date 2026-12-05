import crypto from 'node:crypto';
import { getDb } from '../db/database.js';
import { DEFAULT_MODEL_ID } from '../config/models.js';
import { streamAssistantReply } from './ai.service.js';

export interface AutomationRow {
  id: string;
  user_id: string;
  title: string;
  prompt: string;
  time_hhmm: string;
  repeat_daily: number;
  send_to_phone: number;
  enabled: number;
  last_run_date: string | null;
  last_output: string | null;
  created_at: string;
}

export async function executeAutomation(row: AutomationRow): Promise<string> {
  const db = getDb();
  const abortController = new AbortController();
  const timer = setTimeout(() => abortController.abort(), 15000);

  let output = '';
  try {
    const res = await streamAssistantReply({
      modelId: DEFAULT_MODEL_ID,
      personaId: 'analyst',
      chatSystemPrompt: 'Deliver a crisp, friendly scheduled briefing or reminder in 3-5 short bullets.',
      userDefaultInstructions: '',
      temperature: 0.6,
      history: [],
      userPrompt: row.prompt,
      attachments: [],
      signal: abortController.signal,
      onToken: (chunk) => {
        output += chunk;
      },
    });
    output = output || res.content;
  } finally {
    clearTimeout(timer);
  }

  const today = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  db.prepare(
    `UPDATE automations
     SET last_run_date = ?, last_output = ?, enabled = CASE WHEN repeat_daily = 1 THEN enabled ELSE 0 END
     WHERE id = ?`
  ).run(today, output, row.id);

  if (row.send_to_phone) {
    db.prepare(
      `INSERT INTO phone_commands (id, user_id, device_id, chat_id, message_id, action, payload_json, status, result_message, created_at, updated_at)
       VALUES (?, ?, NULL, NULL, NULL, 'notify', ?, 'pending', NULL, ?, ?)`
    ).run(
      crypto.randomUUID(),
      row.user_id,
      JSON.stringify({
        title: `NovaChat: ${row.title}`,
        content: output.replace(/[#*_`]/g, '').slice(0, 220),
      }),
      nowIso,
      nowIso
    );
  }

  return output;
}

let schedulerHandle: NodeJS.Timeout | null = null;

export function startAutomationScheduler(): void {
  if (schedulerHandle) return;
  schedulerHandle = setInterval(() => {
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const today = now.toISOString().slice(0, 10);

    try {
      const db = getDb();
      const due = db
        .prepare(
          `SELECT * FROM automations
           WHERE enabled = 1 AND time_hhmm = ? AND (last_run_date IS NULL OR last_run_date != ?)`
        )
        .all(hhmm, today) as unknown as AutomationRow[];

      for (const item of due) {
        void executeAutomation(item).catch((err) => {
          console.error('[Scheduler Error]', err);
        });
      }
    } catch {
      // Ignore if DB closed during shutdown
    }
  }, 30_000);
}

export function stopAutomationScheduler(): void {
  if (schedulerHandle) {
    clearInterval(schedulerHandle);
    schedulerHandle = null;
  }
}
