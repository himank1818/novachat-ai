import type { DatabaseSync } from 'node:sqlite';
import { env, isLiveProviderConfigured } from '../config/env.js';
import type { PhoneCommandPayload, RoutineStep } from '../types.js';

const APP_PACKAGES: Record<string, { label: string; packageName: string; fallbackUrl?: string }> = {
  whatsapp: { label: 'WhatsApp', packageName: 'com.whatsapp', fallbackUrl: 'https://wa.me/' },
  youtube: { label: 'YouTube', packageName: 'com.google.android.youtube', fallbackUrl: 'https://m.youtube.com' },
  instagram: { label: 'Instagram', packageName: 'com.instagram.android', fallbackUrl: 'https://instagram.com' },
  spotify: { label: 'Spotify', packageName: 'com.spotify.music', fallbackUrl: 'https://open.spotify.com' },
  maps: { label: 'Google Maps', packageName: 'com.google.android.apps.maps', fallbackUrl: 'https://maps.google.com' },
  'google maps': { label: 'Google Maps', packageName: 'com.google.android.apps.maps', fallbackUrl: 'https://maps.google.com' },
  chrome: { label: 'Chrome', packageName: 'com.android.chrome' },
  gmail: { label: 'Gmail', packageName: 'com.google.android.gm', fallbackUrl: 'mailto:' },
  camera: { label: 'Camera', packageName: 'com.android.camera' },
  clock: { label: 'Clock', packageName: 'com.google.android.deskclock' },
  alarm: { label: 'Clock / Alarm', packageName: 'com.google.android.deskclock' },
  settings: { label: 'Settings', packageName: 'com.android.settings' },
  calculator: { label: 'Calculator', packageName: 'com.google.android.calculator' },
  phone: { label: 'Phone Dialer', packageName: 'com.google.android.dialer', fallbackUrl: 'tel:' },
  dialer: { label: 'Phone Dialer', packageName: 'com.google.android.dialer', fallbackUrl: 'tel:' },
  messages: { label: 'Messages', packageName: 'com.google.android.apps.messaging', fallbackUrl: 'sms:' },
  photos: { label: 'Photos', packageName: 'com.google.android.apps.photos' },
  gallery: { label: 'Gallery', packageName: 'com.google.android.apps.photos' },
  telegram: { label: 'Telegram', packageName: 'org.telegram.messenger' },
};

export interface ContactRow {
  id: string;
  name: string;
  alias: string;
  phone_number: string;
}

export interface RoutineRow {
  id: string;
  name: string;
  trigger_phrase: string;
  actions_json: string;
}

function cleanPhoneDigits(raw: string): string {
  return raw.replace(/[^\d+]/g, '');
}

function findMatchingContact(text: string, contacts: ContactRow[]): ContactRow | null {
  const lower = text.toLowerCase();
  for (const c of contacts) {
    const names = [c.name, c.alias]
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.length >= 2);
    for (const token of names) {
      const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
        return c;
      }
    }
  }
  return null;
}

export function parsePhoneCommand(
  prompt: string,
  contacts: ContactRow[] = []
): PhoneCommandPayload | null {
  const text = prompt.trim();
  if (!text) return null;
  const lower = text.toLowerCase();
  const matchedContact = findMatchingContact(text, contacts);

  // 1. Call command
  if (/\b(call|dial|phone\s+lagao|call\s+lagao|call\s+karo)\b/i.test(text)) {
    const numberMatch = text.match(/(\+?\d[\d\s-]{5,15}\d)/);
    if (numberMatch) {
      const phoneNumber = cleanPhoneDigits(numberMatch[1]);
      return {
        action: 'make_call',
        label: `Call ${phoneNumber}`,
        summary: `Place a phone call to ${phoneNumber}`,
        risk: 'confirm',
        params: { phoneNumber },
        deepLinkUrl: `tel:${phoneNumber}`,
      };
    }

    if (matchedContact) {
      const phoneNumber = cleanPhoneDigits(matchedContact.phone_number);
      return {
        action: 'make_call',
        label: `Call ${matchedContact.name}`,
        summary: `Place a phone call to ${matchedContact.name} (${phoneNumber})`,
        risk: 'confirm',
        params: { contactName: matchedContact.name, phoneNumber },
        deepLinkUrl: `tel:${phoneNumber}`,
      };
    }

    const nameMatch =
      text.match(/^(?:call|dial)\s+([a-z0-9 ._'-]{2,32})/i) ||
      text.match(/^([a-z0-9 ._'-]{2,32})\s+ko\s+(?:call|phone)\s+(?:lagao|karo)/i);
    if (nameMatch) {
      const contactName = nameMatch[1].trim();
      return {
        action: 'make_call',
        label: `Call ${contactName}`,
        summary: `Call "${contactName}" (add this contact in Phone → Contacts for one-tap number resolution)`,
        risk: 'confirm',
        params: { contactName },
        deepLinkUrl: 'tel:',
      };
    }
  }

  // 2. WhatsApp message
  if (/\bwhatsapp\b/i.test(text)) {
    const numMatch = text.match(/(\+?\d[\d\s-]{6,15}\d)/);
    const msgMatch =
      text.match(/(?:saying|message|likho|bhejo|text)\s*[:,-]?\s*(.+)$/i) ||
      text.match(/\bko\s+(?:whatsapp\s+(?:karo|bhejo|message\s+bhejo)|message\s+karo)\s+(.+)$/i);
    const message = msgMatch?.[1]?.trim() || 'Hello!';

    if (numMatch || matchedContact) {
      const phoneNumber = cleanPhoneDigits(numMatch ? numMatch[1] : matchedContact!.phone_number);
      const waDigits = phoneNumber.replace(/^\+/, '');
      const who = matchedContact ? `${matchedContact.name} (${phoneNumber})` : phoneNumber;
      return {
        action: 'send_whatsapp',
        label: `WhatsApp ${matchedContact ? matchedContact.name : phoneNumber}`,
        summary: `Send WhatsApp message to ${who}: "${message}"`,
        risk: 'confirm',
        params: {
          phoneNumber,
          message,
          ...(matchedContact ? { contactName: matchedContact.name } : {}),
        },
        deepLinkUrl: `https://wa.me/${waDigits}?text=${encodeURIComponent(message)}`,
      };
    }

    return {
      action: 'send_whatsapp',
      label: 'Send WhatsApp Message',
      summary: `Open WhatsApp with message: "${message}"`,
      risk: 'confirm',
      params: { message },
      deepLinkUrl: `https://wa.me/?text=${encodeURIComponent(message)}`,
    };
  }

  // 3. SMS command
  if (/\b(sms|text\s+message)\b/i.test(text)) {
    const numMatch = text.match(/(\+?\d[\d\s-]{5,15}\d)/);
    const phoneNumber = numMatch
      ? cleanPhoneDigits(numMatch[1])
      : matchedContact
        ? cleanPhoneDigits(matchedContact.phone_number)
        : '';
    const msgMatch = text.match(/(?:saying|message|likho|bhejo|:)\s*(.+)$/i);
    const message = msgMatch?.[1]?.trim() || '';
    const labelTarget = matchedContact ? matchedContact.name : phoneNumber;
    return {
      action: 'send_sms',
      label: labelTarget ? `SMS ${labelTarget}` : 'Compose SMS',
      summary: phoneNumber
        ? `Send SMS to ${labelTarget || phoneNumber}${message ? `: "${message}"` : ''}`
        : `Compose SMS${message ? `: "${message}"` : ''}`,
      risk: 'confirm',
      params: {
        phoneNumber,
        message,
        ...(matchedContact ? { contactName: matchedContact.name } : {}),
      },
      deepLinkUrl: `sms:${phoneNumber}${message ? `?body=${encodeURIComponent(message)}` : ''}`,
    };
  }

  // 4. Set Alarm
  if (/\balarm\b/i.test(text)) {
    const timeMatch = text.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
    if (timeMatch) {
      let hour = parseInt(timeMatch[1], 10);
      const minute = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
      const meridiem = timeMatch[3]?.toLowerCase();
      if (meridiem === 'pm' && hour < 12) hour += 12;
      if (meridiem === 'am' && hour === 12) hour = 0;
      if (!meridiem && /\b(shaam|raat|evening|night)\b/i.test(text) && hour < 12) hour += 12;

      const hh = String(Math.min(23, Math.max(0, hour))).padStart(2, '0');
      const mm = String(Math.min(59, Math.max(0, minute))).padStart(2, '0');
      return {
        action: 'set_alarm',
        label: `Set Alarm for ${hh}:${mm}`,
        summary: `Set an Android alarm for ${hh}:${mm}`,
        risk: 'low',
        params: { hour: Number(hh), minute: Number(mm), label: 'NovaChat Alarm' },
      };
    }
  }

  // 5. Set Timer
  if (/\btimer\b/i.test(text)) {
    const durMatch = text.match(/(\d+)\s*(sec|second|seconds|min|minute|minutes|hour|hours|hr|hrs)/i);
    if (durMatch) {
      const qty = parseInt(durMatch[1], 10);
      const unit = durMatch[2].toLowerCase();
      const mult = unit.startsWith('h') ? 3600 : unit.startsWith('m') ? 60 : 1;
      const durationSeconds = qty * mult;
      return {
        action: 'set_timer',
        label: `Set ${qty} ${unit} Timer`,
        summary: `Start a ${durationSeconds}-second countdown timer on your phone`,
        risk: 'low',
        params: { durationSeconds, label: 'NovaChat Timer' },
      };
    }
  }

  // 6. Toggle device settings
  if (/\b(flashlight|torch|wifi|wi-fi|bluetooth|dnd|do not disturb|volume)\b/i.test(text)) {
    const setting = lower.includes('torch') || lower.includes('flashlight')
      ? 'flashlight'
      : lower.includes('wifi') || lower.includes('wi-fi')
        ? 'wifi'
        : lower.includes('bluetooth')
          ? 'bluetooth'
          : lower.includes('volume')
            ? 'volume'
            : 'dnd';

    const value = /\b(off|band|disable|mute|down|kam)\b/i.test(text)
      ? setting === 'volume'
        ? 'down'
        : 'off'
      : setting === 'volume' && /\b(up|badhao|increase|full)\b/i.test(text)
        ? 'up'
        : 'on';

    return {
      action: 'toggle_setting',
      label: `Turn ${setting.toUpperCase()} ${value}`,
      summary: `Set phone ${setting} to "${value}" (via paired Android Bridge)`,
      risk: 'confirm',
      params: { setting, value },
    };
  }

  // 7. Maps / Navigation
  if (/\b(maps|directions|navigate|rasta|route)\b/i.test(text)) {
    const query =
      text
        .replace(/\b(open|in|on|google|maps|directions|to|navigate|dikhao|mein|pe|ka|rasta|show|me)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim() || 'nearby';

    return {
      action: 'open_maps',
      label: `Maps: ${query}`,
      summary: `Open Google Maps for "${query}"`,
      risk: 'low',
      params: { query },
      deepLinkUrl: `https://maps.google.com/?q=${encodeURIComponent(query)}`,
    };
  }

  // 8. Open App
  if (/\b(open|launch|kholo|start|chalu\s+karo)\b/i.test(text)) {
    for (const [key, info] of Object.entries(APP_PACKAGES)) {
      if (lower.includes(key)) {
        return {
          action: 'open_app',
          label: `Open ${info.label}`,
          summary: `Launch ${info.label} on your Android phone`,
          risk: 'low',
          params: { appName: info.label, packageName: info.packageName },
          deepLinkUrl: info.fallbackUrl || `intent:#Intent;package=${info.packageName};end`,
        };
      }
    }
  }

  return null;
}

export async function extractPhoneCommandWithGemini(
  prompt: string,
  contacts: ContactRow[]
): Promise<PhoneCommandPayload | null> {
  if (!isLiveProviderConfigured('gemini')) return null;

  const contactList = contacts.map((c) => `${c.name} (${c.alias || '-'}): ${c.phone_number}`).join('; ');
  const instruction = `Extract a single Android phone command from the user's message if they are clearly asking to control their phone (call, sms, whatsapp, open app, set alarm, set timer, toggle wifi/bluetooth/flashlight/dnd/volume, or maps).
If it is NOT a phone command, return {"isPhoneCommand": false}.
Known contacts: ${contactList || 'none'}.
Allowed actions: make_call, send_sms, send_whatsapp, open_app, set_alarm, set_timer, open_maps, toggle_setting.
Return strict JSON only:
{"isPhoneCommand": true, "action": "...", "label": "...", "summary": "...", "risk": "low"|"confirm", "params": {...}}`;

  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(
        env.GEMINI_API_KEY
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: instruction }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
        }),
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const raw = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      isPhoneCommand?: boolean;
      action?: PhoneCommandPayload['action'];
      label?: string;
      summary?: string;
      risk?: 'low' | 'confirm';
      params?: Record<string, string | number>;
    };
    if (!parsed.isPhoneCommand || !parsed.action || !parsed.label) return null;
    return {
      action: parsed.action,
      label: parsed.label,
      summary: parsed.summary || parsed.label,
      risk: parsed.risk === 'low' ? 'low' : 'confirm',
      params: parsed.params ?? {},
    };
  } catch {
    return null;
  }
}

export async function resolvePhoneTurn(
  db: DatabaseSync,
  userId: string,
  personaId: string,
  prompt: string
): Promise<{
  command: PhoneCommandPayload | null;
  statusReply: string | null;
}> {
  const lower = prompt.trim().toLowerCase();

  // 1. Phone status / battery / notifications query
  if (
    /\b(battery|charging|phone\s+status|notifications?|missed\s+call)\b/i.test(prompt) &&
    /\b(phone|mere|device|kitni|check|dikhao|show|what|is|status)\b/i.test(prompt)
  ) {
    const devices = db
      .prepare(
        `SELECT device_name, telemetry_json, last_seen_at FROM paired_devices
         WHERE user_id = ? ORDER BY last_seen_at DESC LIMIT 1`
      )
      .all(userId) as unknown as Array<{
      device_name: string;
      telemetry_json: string | null;
      last_seen_at: string | null;
    }>;

    if (devices.length === 0) {
      return {
        command: null,
        statusReply:
          'No Android device is paired yet. Click **Phone** in the top header and pair Termux (`android-bridge/termux-bridge.sh`) to read live battery & notifications from your phone.',
      };
    }

    const dev = devices[0];
    let tel: { batteryPct?: number; isCharging?: boolean; notifications?: Array<{ title?: string; content?: string }> } = {};
    if (dev.telemetry_json) {
      try {
        tel = JSON.parse(dev.telemetry_json);
      } catch {
        tel = {};
      }
    }

    const notifLines =
      tel.notifications && tel.notifications.length > 0
        ? tel.notifications
            .slice(0, 5)
            .map((n) => `- **${n.title || 'App'}**: ${n.content || ''}`)
            .join('\n')
        : '- No recent notifications cached.';

    return {
      command: null,
      statusReply: `### Phone Status: **${dev.device_name}**
- **Battery:** ${tel.batteryPct !== undefined ? `${tel.batteryPct}%` : 'Waiting for telemetry'} ${
        tel.isCharging ? '⚡ Charging' : ''
      }
- **Last Seen:** ${dev.last_seen_at ? new Date(dev.last_seen_at).toLocaleString() : 'Never'}

**Recent Notifications:**
${notifLines}`,
    };
  }

  // 2. Custom Routines check
  const routines = db
    .prepare('SELECT id, name, trigger_phrase, actions_json FROM phone_routines WHERE user_id = ?')
    .all(userId) as unknown as RoutineRow[];

  for (const r of routines) {
    const trig = r.trigger_phrase.trim().toLowerCase();
    if (trig && lower.includes(trig)) {
      let steps: RoutineStep[] = [];
      try {
        steps = JSON.parse(r.actions_json) as RoutineStep[];
      } catch {
        steps = [];
      }
      if (steps.length > 0) {
        return {
          command: {
            action: 'routine',
            label: `Run Routine: ${r.name}`,
            summary: `Executes ${steps.length} actions: ${steps.map((s) => s.action).join(', ')}`,
            risk: 'confirm',
            params: { routineName: r.name, stepCount: steps.length },
            steps,
          },
          statusReply: null,
        };
      }
    }
  }

  // 3. Deterministic parser + Contact resolution
  const contacts = db
    .prepare('SELECT id, name, alias, phone_number FROM phone_contacts WHERE user_id = ?')
    .all(userId) as unknown as ContactRow[];

  let command = parsePhoneCommand(prompt, contacts);

  // 4. Optional Gemini Function-Calling extraction for complex Hinglish when in Phone persona
  if (!command && personaId === 'phone') {
    command = await extractPhoneCommandWithGemini(prompt, contacts);
  }

  return { command, statusReply: null };
}

export function buildPhoneCommandReply(cmd: PhoneCommandPayload): string {
  if (cmd.action === 'routine' && cmd.steps) {
    const list = cmd.steps.map((s, i) => `${i + 1}. \`${s.action}\` (${JSON.stringify(s.params)})`).join('\n');
    return `**Routine Ready:** ${cmd.label}\n\n${list}\n\nClick **Run via Android Bridge** below to execute all steps on your phone.`;
  }

  const bridgeNote =
    cmd.action === 'set_alarm' || cmd.action === 'set_timer' || cmd.action === 'toggle_setting'
      ? 'This action uses your **Paired Android Bridge** (Termux / MacroDroid / Tasker).'
      : 'Click **Open on Phone** below to run directly on Android, or **Run via Android Bridge** to queue for your paired device.';

  return `**Phone Command Ready:** ${cmd.summary}\n\n${bridgeNote}`;
}
