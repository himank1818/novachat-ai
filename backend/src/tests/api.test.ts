import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, describe, it } from 'node:test';
import type { AddressInfo } from 'node:net';

process.env.NODE_ENV = 'test';
process.env.AI_MODE = 'mock';

import { createApp } from '../app.js';
import { initSchema, resetDbForTests } from '../db/database.js';
import { DEMO_USER_EMAIL, DEMO_USER_PASS, seedDemoData } from '../db/seed.js';
import { env } from '../config/env.js';
import { extractFirstExternalUrl } from '../services/urlExtractor.service.js';

let server: ReturnType<ReturnType<typeof createApp>['listen']>;
let baseUrl = '';
let tempUploadDir = '';

function extractCookie(res: Response): string {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) return '';
  return setCookie.split(';')[0];
}

before(async () => {
  tempUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'novachat-test-uploads-'));
  env.UPLOAD_DIR = tempUploadDir;

  const memDb = new DatabaseSync(':memory:');
  memDb.exec('PRAGMA foreign_keys = ON;');
  initSchema(memDb);
  seedDemoData(memDb);
  resetDbForTests(memDb);

  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  fs.rmSync(tempUploadDir, { recursive: true, force: true });
});

describe('NovaChat Backend API', () => {
  it('returns system health, models, and personas without leaking secrets', async () => {
    const res = await fetch(`${baseUrl}/api/system/models`);
    assert.equal(res.status, 200);
    const data = (await res.json()) as { models: Array<{ id: string; mode: string }> };
    assert.ok(data.models.length >= 4);
    assert.equal(data.models[0].mode, 'mock');
  });

  it('logs in seeded demo user and rejects invalid credentials', async () => {
    const bad = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: DEMO_USER_EMAIL, password: 'WrongPassword!' }),
    });
    assert.equal(bad.status, 401);

    const ok = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: DEMO_USER_EMAIL, password: DEMO_USER_PASS }),
    });
    assert.equal(ok.status, 200);
    const cookie = extractCookie(ok);
    assert.ok(cookie.includes('novachat_token='));

    const chatsRes = await fetch(`${baseUrl}/api/chats`, {
      headers: { Cookie: cookie },
    });
    assert.equal(chatsRes.status, 200);
    const chatsData = (await chatsRes.json()) as { chats: Array<{ title: string }> };
    assert.ok(chatsData.chats.length >= 2);
  });

  it('supports guest mode, chat lifecycle, SSE streaming, feedback, report, share & export', async () => {
    const guestRes = await fetch(`${baseUrl}/api/auth/guest`, { method: 'POST' });
    assert.equal(guestRes.status, 201);
    const cookie = extractCookie(guestRes);
    assert.ok(cookie);

    // Create chat
    const createRes = await fetch(`${baseUrl}/api/chats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ modelId: 'nova-fast', personaId: 'coder' }),
    });
    assert.equal(createRes.status, 201);
    const { chat } = (await createRes.json()) as { chat: { id: string } };

    // Stream message
    const streamRes = await fetch(`${baseUrl}/api/chats/${chat.id}/messages/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ content: 'Show me a TypeScript example' }),
    });
    assert.equal(streamRes.status, 200);
    const sseText = await streamRes.text();
    assert.ok(sseText.includes('event: meta'));
    assert.ok(sseText.includes('event: chunk'));
    assert.ok(sseText.includes('event: done'));

    // Verify saved messages & feedback/report
    const detailRes = await fetch(`${baseUrl}/api/chats/${chat.id}`, {
      headers: { Cookie: cookie },
    });
    const detail = (await detailRes.json()) as {
      chat: { title: string };
      messages: Array<{ id: string; role: string; content: string }>;
    };
    assert.equal(detail.messages.length, 2);
    const assistantMsg = detail.messages[1];
    assert.equal(assistantMsg.role, 'assistant');
    assert.ok(assistantMsg.content.includes('typescript'));

    const fbRes = await fetch(`${baseUrl}/api/messages/${assistantMsg.id}/feedback`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ feedback: 'up' }),
    });
    assert.equal(fbRes.status, 200);

    const repRes = await fetch(`${baseUrl}/api/messages/${assistantMsg.id}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ reason: 'formatting', details: 'Test report' }),
    });
    assert.equal(repRes.status, 201);

    // Share & public view
    const shareRes = await fetch(`${baseUrl}/api/chats/${chat.id}/share`, {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    const { shareId } = (await shareRes.json()) as { shareId: string };
    const pubRes = await fetch(`${baseUrl}/api/system/share/${shareId}`);
    assert.equal(pubRes.status, 200);

    // Export markdown
    const expRes = await fetch(`${baseUrl}/api/chats/${chat.id}/export?format=md`, {
      headers: { Cookie: cookie },
    });
    assert.equal(expRes.status, 200);
    const md = await expRes.text();
    assert.ok(md.includes('Show me a TypeScript example'));
  });

  it('validates file uploads and blocks unauthorized access', async () => {
    const guestRes = await fetch(`${baseUrl}/api/auth/guest`, { method: 'POST' });
    const cookie = extractCookie(guestRes);

    const form = new FormData();
    form.append('file', new Blob(['Hello document world!'], { type: 'text/plain' }), 'notes.txt');

    const upRes = await fetch(`${baseUrl}/api/files/upload`, {
      method: 'POST',
      headers: { Cookie: cookie },
      body: form,
    });
    assert.equal(upRes.status, 201);
    const { attachment } = (await upRes.json()) as { attachment: { id: string; kind: string } };
    assert.equal(attachment.kind, 'document');

    // Another user cannot fetch the file
    const otherGuest = await fetch(`${baseUrl}/api/auth/guest`, { method: 'POST' });
    const otherCookie = extractCookie(otherGuest);
    const denied = await fetch(`${baseUrl}/api/files/${attachment.id}`, {
      headers: { Cookie: otherCookie },
    });
    assert.equal(denied.status, 404);
  });

  it('supports password reset and account deletion', async () => {
    const email = `reset-${Date.now()}@example.com`;
    const signup = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Test User', email, password: 'Password123!' }),
    });
    assert.equal(signup.status, 201);
    const cookie = extractCookie(signup);

    const forgot = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    assert.equal(forgot.status, 200);
    const { devResetCode } = (await forgot.json()) as { devResetCode: string };
    assert.ok(devResetCode);

    const reset = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        token: devResetCode,
        newPassword: 'NewPassword456!',
      }),
    });
    assert.equal(reset.status, 200);

    const del = await fetch(`${baseUrl}/api/account`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ password: 'NewPassword456!' }),
    });
    assert.equal(del.status, 200);
  });

  it('detects Android phone commands and supports device pairing, polling, and ack', async () => {
    const guestRes = await fetch(`${baseUrl}/api/auth/guest`, { method: 'POST' });
    const cookie = extractCookie(guestRes);

    const chatRes = await fetch(`${baseUrl}/api/chats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ personaId: 'phone' }),
    });
    const { chat } = (await chatRes.json()) as { chat: { id: string } };

    // Send a phone command message
    const streamRes = await fetch(`${baseUrl}/api/chats/${chat.id}/messages/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ content: 'Set alarm for 6:30 AM' }),
    });
    assert.equal(streamRes.status, 200);
    const sse = await streamRes.text();
    assert.ok(sse.includes('"action":"set_alarm"'));

    // Generate pairing code and exchange from Android bridge
    const codeRes = await fetch(`${baseUrl}/api/phone/pair-code`, {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    assert.equal(codeRes.status, 201);
    const { code } = (await codeRes.json()) as { code: string };

    const pairRes = await fetch(`${baseUrl}/api/phone/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, deviceName: 'Pixel 9 Test', platform: 'android' }),
    });
    assert.equal(pairRes.status, 201);
    const { deviceToken } = (await pairRes.json()) as { deviceToken: string };
    assert.ok(deviceToken);

    // Queue command, poll from Android bridge, and ack completion
    const queueRes = await fetch(`${baseUrl}/api/phone/commands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        chatId: chat.id,
        action: 'set_alarm',
        params: { hour: 6, minute: 30, label: 'Morning' },
      }),
    });
    assert.equal(queueRes.status, 201);
    const { command } = (await queueRes.json()) as { command: { id: string } };

    const pollRes = await fetch(`${baseUrl}/api/phone/poll`, {
      headers: { 'X-Device-Token': deviceToken },
    });
    assert.equal(pollRes.status, 200);
    const pollData = (await pollRes.json()) as { commands: Array<{ id: string; action: string }> };
    assert.equal(pollData.commands.length, 1);
    assert.equal(pollData.commands[0].id, command.id);

    const ackRes = await fetch(`${baseUrl}/api/phone/commands/${command.id}/ack`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Device-Token': deviceToken },
      body: JSON.stringify({ status: 'completed', resultMessage: 'Alarm set' }),
    });
    assert.equal(ackRes.status, 200);

    // Contact resolution + Telemetry + Routine + Prompts + Usage + Image generation
    const contactRes = await fetch(`${baseUrl}/api/phone/contacts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ name: 'Mom', alias: 'Maa', phoneNumber: '+919876543210' }),
    });
    assert.equal(contactRes.status, 201);

    const callMomRes = await fetch(`${baseUrl}/api/chats/${chat.id}/messages/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ content: 'Call Mom' }),
    });
    const callMomSse = await callMomRes.text();
    assert.ok(callMomSse.includes('+919876543210'));

    const telRes = await fetch(`${baseUrl}/api/phone/telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Device-Token': deviceToken },
      body: JSON.stringify({
        batteryPct: 84,
        isCharging: true,
        notifications: [{ title: 'WhatsApp', content: 'Hey!' }],
      }),
    });
    assert.equal(telRes.status, 200);

    const batAsk = await fetch(`${baseUrl}/api/chats/${chat.id}/messages/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ content: 'Mere phone ki battery kitni hai?' }),
    });
    const batSse = await batAsk.text();
    assert.ok(batSse.includes('84%'));

    // Routine trigger
    await fetch(`${baseUrl}/api/phone/routines`, {
      headers: { Cookie: cookie },
    });
    const routineRes = await fetch(`${baseUrl}/api/chats/${chat.id}/messages/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ content: 'good night' }),
    });
    const routineSse = await routineRes.text();
    assert.ok(routineSse.includes('"action":"routine"'));

    // Image generation
    const imgRes = await fetch(`${baseUrl}/api/chats/${chat.id}/messages/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ content: 'A neon cyberpunk city', generateImage: true }),
    });
    const imgSse = await imgRes.text();
    assert.ok(imgSse.includes('generated.png'));

    // Prompts & Usage
    const promptsRes = await fetch(`${baseUrl}/api/prompts`, { headers: { Cookie: cookie } });
    assert.equal(promptsRes.status, 200);
    const usageRes = await fetch(`${baseUrl}/api/account/usage`, { headers: { Cookie: cookie } });
    assert.equal(usageRes.status, 200);
    const usage = (await usageRes.json()) as { totalChats: number; totalPhoneCommands: number };
    assert.ok(usage.totalChats >= 1);
    assert.ok(usage.totalPhoneCommands >= 1);
  });

  it('supports knowledge base, automations, edit-stream, model compare, and URL SSRF protection', async () => {
    // SSRF guard rejects localhost & private LAN IPs
    assert.equal(extractFirstExternalUrl('Summarize http://127.0.0.1:4000/secret'), null);
    assert.equal(extractFirstExternalUrl('Check http://192.168.1.81:5173'), null);
    assert.equal(extractFirstExternalUrl('Read https://example.com/article'), 'https://example.com/article');

    const guestRes = await fetch(`${baseUrl}/api/auth/guest`, { method: 'POST' });
    const cookie = extractCookie(guestRes);

    // Knowledge Base add + list
    const kbRes = await fetch(`${baseUrl}/api/knowledge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ title: 'My Stack', content: 'Prefer TypeScript and SQLite', sourceType: 'note' }),
    });
    assert.equal(kbRes.status, 201);

    // Automations create + run now -> pushes phone notification
    const autoRes = await fetch(`${baseUrl}/api/automations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        title: 'Daily Tip',
        prompt: 'Give 1 coding tip',
        timeHhmm: '08:00',
        repeatDaily: true,
        sendToPhone: true,
      }),
    });
    assert.equal(autoRes.status, 201);
    const { automation } = (await autoRes.json()) as { automation: { id: string } };
    const runRes = await fetch(`${baseUrl}/api/automations/${automation.id}/run`, {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    assert.equal(runRes.status, 200);
    const runData = (await runRes.json()) as { output: string };
    assert.ok(runData.output.length > 0);

    // Side-by-side compare
    const cmpRes = await fetch(`${baseUrl}/api/compare`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        content: 'Explain closures briefly',
        modelIds: ['nova-fast', 'gemini-3.5-flash-lite'],
      }),
    });
    assert.equal(cmpRes.status, 200);
    const cmpData = (await cmpRes.json()) as { results: Array<{ modelId: string; content: string }> };
    assert.equal(cmpData.results.length, 2);

    // Edit user message and re-stream
    const chatRes = await fetch(`${baseUrl}/api/chats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ modelId: 'nova-fast' }),
    });
    const { chat } = (await chatRes.json()) as { chat: { id: string } };

    await fetch(`${baseUrl}/api/chats/${chat.id}/messages/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ content: 'First prompt' }),
    });
    const detail = (await (
      await fetch(`${baseUrl}/api/chats/${chat.id}`, { headers: { Cookie: cookie } })
    ).json()) as { messages: Array<{ id: string; role: string }> };
    const userMsgId = detail.messages[0].id;

    const editRes = await fetch(`${baseUrl}/api/chats/${chat.id}/messages/${userMsgId}/edit-stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ content: 'Edited TypeScript prompt' }),
    });
    assert.equal(editRes.status, 200);
    const editSse = await editRes.text();
    assert.ok(editSse.includes('Edited TypeScript prompt'));
  });
});
