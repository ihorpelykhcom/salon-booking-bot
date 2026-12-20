import { webhookCallback } from 'grammy';
import type { Bot } from 'grammy';
import { loadConfig } from '../config/env.ts';
import type { AppConfig, Env } from '../config/env.ts';
import { createBot } from './create-bot.ts';

let cachedBotInfo: Bot['botInfo'] | null = null;
let cachedBotToken: string | null = null;

export async function handleTelegramWebhook(
  request: Request,
  env: Env,
  executionCtx?: ExecutionContext,
): Promise<Response> {
  let config: AppConfig;
  try {
    config = loadConfig(env);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(JSON.stringify({ event: 'worker_configuration_error', error: message }));
    return new Response('Worker is not configured', { status: 503 });
  }

  const suppliedSecret = request.headers.get('X-Telegram-Bot-Api-Secret-Token') ?? '';
  if (!(await secretsMatch(suppliedSecret, config.webhookSecret))) {
    return new Response('Unauthorized', { status: 401 });
  }

  const botInfo = cachedBotToken === config.botToken ? cachedBotInfo : null;
  const waitUntil = typeof executionCtx?.waitUntil === 'function'
    ? (promise: Promise<unknown>) => executionCtx.waitUntil(promise)
    : undefined;

  try {
    const bot = createBot(config, { botInfo, waitUntil });
    if (!botInfo) {
      await bot.init();
      cachedBotInfo = bot.botInfo;
      cachedBotToken = config.botToken;
    }
    return await webhookCallback(bot, 'cloudflare-mod')(request);
  } catch (error: unknown) {
    if (!botInfo) {
      cachedBotInfo = null;
      cachedBotToken = null;
    }
    const message = error instanceof Error ? error.message : String(error);
    console.error(JSON.stringify({ event: 'webhook_handler_failed', error: message }));
    return new Response('Internal server error', { status: 500 });
  }
}

async function secretsMatch(received: string, expected: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [receivedHash, expectedHash] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(received)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);
  const left = new Uint8Array(receivedHash);
  const right = new Uint8Array(expectedHash);
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}
