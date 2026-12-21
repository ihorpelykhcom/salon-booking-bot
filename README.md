# Salon Booking Bot

Appointment booking Telegram bot for salons/studios with live slot scheduling, rescheduling, waitlist, reviews, and `.ics` export on Cloudflare Workers + D1.

## Features

- Interactive booking flow: service -> master -> date -> available time slot
- Strict slot validation (`minLeadTimeMinutes`, `maxDaysAhead`, breaks, days off, race-safe inserts)
- Reschedule, cancellation deadline checks, and automatic waitlist notifications on free slots
- Automated 24h and 2h reminders via cron (`*/15 * * * *`) with atomic claim locking
- Post-visit 1–5 star ratings and master average rating display
- Admin panel: status transitions, pagination/filters, services & days-off CRUD, client notes, `.ics` export

## Tech Stack

- **Runtime:** Cloudflare Workers (`compatibilityDate: 2026-12-06`)
- **Language:** Strict TypeScript (`<= 200` lines per source module)
- **Bot Framework:** [grammY](https://grammy.dev/)
- **Database:** Cloudflare D1 (parameterized SQL)
- **Tests:** Node.js native test runner (`node --test`)
- **CI:** GitHub Actions (`.github/workflows/ci.yml`)
- **Scheduled Trigger:** `*/15 * * * *`

## Architecture

```text
src/
├── app
│   ├── create-bot.ts
│   └── webhook.ts
├── config
│   └── env.ts
├── features
│   ├── admin
│   │   ├── catalog-handlers.ts
│   │   ├── catalog-repository.ts
│   │   ├── catalog-views.ts
│   │   ├── handlers.ts
│   │   ├── repository.ts
│   │   ├── service.ts
│   │   ├── types.ts
│   │   └── views.ts
│   ├── appointments
│   │   ├── handlers.ts
│   │   ├── repository.ts
│   │   ├── service.ts
│   │   └── types.ts
│   ├── booking
│   │   ├── callbacks.ts
│   │   ├── confirmation-handlers.ts
│   │   ├── draft-repository.ts
│   │   ├── handlers.ts
│   │   ├── keyboards.ts
│   │   ├── repository.ts
│   │   ├── schedule-repository.ts
│   │   ├── selection-handlers.ts
│   │   ├── service.ts
│   │   ├── slots.ts
│   │   ├── types.ts
│   │   └── views.ts
│   ├── menu
│   │   ├── handlers.ts
│   │   └── keyboards.ts
│   ├── reminders
│   │   └── service.ts
│   ├── reviews
│   │   └── service.ts
│   └── waitlist
│       └── service.ts
├── shared
│   ├── date-time.ts
│   ├── html.ts
│   ├── ics.ts
│   ├── menu-labels.ts
│   ├── notifications.ts
│   ├── phone.ts
│   └── telegram.ts
└── index.ts
```

## Environment Variables & Secrets

Copy `.dev.vars.example` to `.dev.vars` for local development. **Never commit `.dev.vars` or real tokens.**

| Name | Type | Description |
|---|---|---|
| `BOT_TOKEN` | Secret | Required secret configured via Cloudflare Dashboard / `cf deploy --secrets-file` |
| `WEBHOOK_SECRET` | Secret | Required secret configured via Cloudflare Dashboard / `cf deploy --secrets-file` |
| `BOT_ID` | Var | Environment variable (set in `cloudflare.config.ts` or Cloudflare Dashboard) |
| `PUBLIC_URL` | Var | Environment variable (set in `cloudflare.config.ts` or Cloudflare Dashboard) |
| `TIME_ZONE` | Var | Environment variable (set in `cloudflare.config.ts` or Cloudflare Dashboard) |
| `SALON_ADDRESS` | Var | Environment variable (set in `cloudflare.config.ts` or Cloudflare Dashboard) |
| `SALON_PHONE` | Var | Environment variable (set in `cloudflare.config.ts` or Cloudflare Dashboard) |
| `SUPPORT_URL` | Var | Environment variable (set in `cloudflare.config.ts` or Cloudflare Dashboard) |
| `ADMIN_IDS` | Var | Environment variable (set in `cloudflare.config.ts` or Cloudflare Dashboard) |
| `MIN_LEAD_TIME_MINUTES` | Var | Environment variable (set in `cloudflare.config.ts` or Cloudflare Dashboard) |
| `MAX_DAYS_AHEAD` | Var | Environment variable (set in `cloudflare.config.ts` or Cloudflare Dashboard) |
| `CANCEL_DEADLINE_HOURS` | Var | Environment variable (set in `cloudflare.config.ts` or Cloudflare Dashboard) |
| `SLOT_STEP_MINUTES` | Var | Environment variable (set in `cloudflare.config.ts` or Cloudflare Dashboard) |

## Quick Start

**Prerequisites:** Node.js >= 22.18 and a Cloudflare account.

```bash
npm install
cp .dev.vars.example .dev.vars
# Fill in your secrets in .dev.vars
npm run typecheck
npm test
npm run dev
```

## Database Migrations

Migrations are stored in `migrations/`:

- `migrations/0001_initial.sql`
- `migrations/0002_enhancements.sql`
- `migrations/0003_salon_enhancements.sql`

Replace `YOUR_D1_DATABASE_ID` in `cloudflare.config.ts` and `package.json` (or configure the `DB` binding in the Cloudflare Dashboard), then run:

```bash
npm run db:migrate:local
npm run db:migrate:remote
```

## Deployment & Webhook

Deploy via Cloudflare Workers (Dashboard GitHub integration or CLI):

```bash
npx cf deploy --secrets-file .dev.vars
```

Register your Telegram webhook using **your own** deployed Worker URL:

```bash
curl -X POST "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://<YOUR_WORKER_DOMAIN>/webhook","secret_token":"<WEBHOOK_SECRET>"}'
```

Health check endpoint:

```text
GET https://<YOUR_WORKER_DOMAIN>/health
```

Returns `200 OK` with `{"ok": true, "botId": "...", "db": "ok", "timestamp": "..."}` (or `503` if D1 is unreachable).

## Testing

Unit tests (`tests/booking.test.ts`, `tests/enhancements.test.ts`, `tests/shared.test.ts`):

```bash
npm test
```

## License

[MIT](./LICENSE)
