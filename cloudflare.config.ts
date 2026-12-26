import { bindings, defineConfig, triggers } from 'cf/config';

const botId = process.env.BOT_ID ?? 'salon-booking-bot';
const publicUrl = process.env.PUBLIC_URL ?? 'https://bot.example.com';
const botDomain = process.env.BOT_DOMAIN;
const adminIds = process.env.ADMIN_IDS ?? '8331424769';
const supportUrl = process.env.SUPPORT_URL ?? 'https://t.me/your_support';

export default defineConfig({
  worker: {
    name: 'salon-booking-bot',
    entrypoint: './src/worker-api.ts',
    compatibilityFlags: ['nodejs_compat'],
    workersDev: true,
    compatibilityDate: '2026-12-06',
    ...(botDomain ? { domains: [botDomain] } : {}),
    observability: {
      enabled: true,
      traces: { enabled: true, headSamplingRate: 0.1 },
      logs: { enabled: true, invocationLogs: true },
    },
    triggers: [triggers.scheduled({ schedule: '*/15 * * * *' })],
    env: {
      BACKEND_API_URL: bindings.text(process.env.BACKEND_API_URL ?? 'https://demo.api.ihorcore.com'),
      INTERNAL_API_SECRET: bindings.secret(),
      BOT_ID: bindings.text(botId),
      PUBLIC_URL: bindings.text(publicUrl),
      BOT_TOKEN: bindings.secret(),
      WEBHOOK_SECRET: bindings.secret(),
      TIME_ZONE: bindings.text('Europe/Kyiv'),
      SALON_ADDRESS: bindings.text('Адреса салону уточнюється'),
      SALON_PHONE: bindings.text('Зверніться до підтримки салону'),
      SUPPORT_URL: bindings.text(supportUrl),
      ADMIN_IDS: bindings.text(adminIds),
      MIN_LEAD_TIME_MINUTES: bindings.text('120'),
      MAX_DAYS_AHEAD: bindings.text('30'),
      CANCEL_DEADLINE_HOURS: bindings.text('3'),
      SLOT_STEP_MINUTES: bindings.text('30'),
    },
  },
});
