import { createApp } from './app.js';
import { env } from './config/env.js';
import { closeDb, getDb } from './db/database.js';
import { seedDemoData } from './db/seed.js';
import { startAutomationScheduler, stopAutomationScheduler } from './services/scheduler.service.js';

const db = getDb();
seedDemoData(db);
startAutomationScheduler();

const app = createApp();
const server = app.listen(env.PORT, '0.0.0.0', () => {
  const modeLabel =
    env.AI_MODE === 'mock' || (!env.hasOpenAI && !env.hasGemini)
      ? 'Mock Mode (no external API keys required)'
      : `Live Mode (OpenAI=${env.hasOpenAI}, Gemini=${env.hasGemini})`;

  console.log(`NovaChat API listening on http://localhost:${env.PORT} [${modeLabel}]`);
});

function shutdown() {
  stopAutomationScheduler();
  server.close(() => {
    closeDb();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
