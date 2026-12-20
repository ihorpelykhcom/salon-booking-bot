import { bindings, defineConfig, triggers } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'salon-booking-bot',
    entrypoint: './src/index.ts',
    compatibilityDate: '2026-12-06',
    observability: {
      enabled: true,
      traces: { enabled: true, headSamplingRate: 0.1 },
      logs: { enabled: true, invocationLogs: true },
    },
    triggers: [triggers.scheduled({ schedule: '*/15 * * * *' })],
    env: {
      DB: bindings.d1({ name: 'salon-booking-db', id: 'YOUR_D1_DATABASE_ID' }),
      BOT_ID: bindings.text('your-bot-id'),
      PUBLIC_URL: bindings.text('https://bot.example.com'),
      BOT_TOKEN: bindings.secret(),
      WEBHOOK_SECRET: bindings.secret(),
      TIME_ZONE: bindings.text('Europe/Kyiv'),
      SALON_ADDRESS: bindings.text('Адреса салону уточнюється'),
      SALON_PHONE: bindings.text('Зверніться до підтримки салону'),
      SUPPORT_URL: bindings.text('https://t.me/your_support'),
      ADMIN_IDS: bindings.text('YOUR_TELEGRAM_USER_ID'),
      MIN_LEAD_TIME_MINUTES: bindings.text('120'),
      MAX_DAYS_AHEAD: bindings.text('30'),
      CANCEL_DEADLINE_HOURS: bindings.text('3'),
      SLOT_STEP_MINUTES: bindings.text('30'),
    },
  },
});
