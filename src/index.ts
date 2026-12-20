import { Api } from 'grammy';
import { handleTelegramWebhook } from './app/webhook.ts';
import { loadConfig } from './config/env.ts';
import type { AppConfig, Env } from './config/env.ts';
import { sendDueReminders } from './features/reminders/service.ts';

async function healthResponse(env: { DB?: D1Database; BOT_ID?: string }): Promise<Response> {
  let db: 'ok' | 'error' = 'ok';
  try {
    if (!env.DB) throw new Error('missing_db');
    await env.DB.prepare('SELECT 1').first();
  } catch {
    db = 'error';
  }
  return new Response(
    JSON.stringify({
      ok: db === 'ok',
      botId: env.BOT_ID ?? null,
      db,
      timestamp: new Date().toISOString(),
    }),
    {
      status: db === 'ok' ? 200 : 503,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    },
  );
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/health') return healthResponse(env);
    if (request.method === 'GET' && url.pathname === '/') {
      return new Response('Salon booking bot is running');
    }
    if (request.method !== 'POST' || url.pathname !== '/webhook') {
      return new Response('Not found', { status: 404 });
    }
    return handleTelegramWebhook(request, env, ctx);
  },

  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    let config: AppConfig;
    try {
      config = loadConfig(env);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(JSON.stringify({ event: 'cron_configuration_error', error: message }));
      return;
    }
    const api = new Api(config.botToken);
    const task = sendDueReminders(config.db, api, config);
    if (typeof ctx?.waitUntil === 'function') {
      ctx.waitUntil(task);
    } else {
      await task;
    }
  },
};
