# Salon booking bot

Telegram booking bot built with Node.js, grammY, Cloudflare Workers and Cloudflare D1. The Worker receives Telegram updates through a webhook; D1 stores the schedule, clients, drafts and appointments. No local SQLite database is used at runtime.


## Project structure

```text
salon-booking-bot/
├── migrations/                 # Versioned D1 SQL migrations
├── src/
│   ├── app/                    # Composition root and webhook adapter
│   ├── config/                 # Worker environment parsing and validation
│   ├── features/
│   │   ├── admin/              # Admin handlers and D1 repository
│   │   ├── appointments/       # Client appointments and cancellation
│   │   ├── booking/            # Booking flow, slots, keyboards and D1 repository
│   │   └── menu/               # Main menu and contact details
│   ├── shared/                 # Date/time and message formatting helpers
│   └── index.js                # Cloudflare Worker entrypoint
├── cloudflare.config.ts        # Worker, D1 binding, secrets and runtime settings
└── seed.example.sql            # Example salon data for D1
```

Handlers translate Telegram updates into service calls. Services hold booking rules. Feature repositories own D1 queries. `src/app/create-bot.js` wires these pieces together; the Worker entrypoint only routes HTTP requests.

## Included in this starter

- Service, master, weekly schedule, breaks and days-off tables.
- Booking flow for service, master, date, time, name and phone.
- Local-time slot generation with a minimum lead time and service duration.
- Appointment overlap checks and a final availability check before confirmation.
- Client future appointments and cancellation deadline.
- Admin allowlist and a basic `/admin` list of upcoming appointments.
- Booking draft timeout (30 minutes), webhook secret validation and admin notifications.

Google Calendar, reminder delivery, rescheduling, full admin CRUD, and master/service deactivation notifications are not wired yet. There is no two-way Google Calendar sync in this starter.

## Setup

1. Install Node.js 22.18 or newer and dependencies:

   ```sh
   npm install
   ```

2. Use the shared D1 database `salon-booking-db` in region EEUR. It is already created and bound by database ID in all four bot projects; do not create a separate database for this bot.

3. The salon schema is already applied remotely. For a local development database, run:

   ```sh
   npm run db:migrate:local
   ```

   The `DB` binding in `cloudflare.config.ts` refers to the shared database. Use `cf` CLI 1.0.0-rc.4 or newer for project commands; apply remote migrations only when this project gains a new migration.

4. Copy `.dev.vars.example` to `.dev.vars`, then set `BOT_TOKEN`, `WEBHOOK_SECRET`, the admin Telegram IDs, timezone, salon address and phone. Keep `.dev.vars` private; it is ignored by Git.

5. Add real services, masters and weekly hours to D1 using the Cloudflare dashboard's D1 console. `seed.example.sql` shows the expected format; change the sample data before using it.

6. Start the local Worker:

   ```sh
   npm run dev
   ```

   To receive local Telegram webhooks, expose the local URL through a secure HTTPS tunnel and register that URL with Telegram's `setWebhook` API. Telegram's `secret_token` must match `WEBHOOK_SECRET`.

6. For production, add `BOT_TOKEN` and `WEBHOOK_SECRET` as Worker secrets. Set salon details, timezone, admin IDs and booking rules in the `worker.env` section of `cloudflare.config.ts`, then deploy:

   ```sh
   npm run deploy
   ```

   Register `https://<worker-name>.<your-subdomain>.workers.dev/webhook` with Telegram. Send the same value as `WEBHOOK_SECRET` in Telegram's `secret_token` parameter; the Worker checks it against the `X-Telegram-Bot-Api-Secret-Token` header. For example, submit `url=https://<worker-name>.<your-subdomain>.workers.dev/webhook` and `secret_token=<WEBHOOK_SECRET>` to `https://api.telegram.org/bot<TOKEN>/setWebhook`.

## Rules and behavior

- Store appointment timestamps in UTC; generate and display slots in `TIME_ZONE`.
- Slots respect weekly working hours, breaks, one-off days off, service duration, `MIN_LEAD_TIME_MINUTES`, and active appointments.
- Booking drafts expire after 30 minutes.
- Cancellation is available until `CANCEL_DEADLINE_HOURS` before the appointment; late cancellations ask the client to contact the salon.
- The booking confirmation checks availability again immediately before inserting the appointment.
- Service name, price and master name are copied into the appointment row so historical records remain readable if catalog data changes.

## Bot commands

- `/start` — show the main menu.
- `/cancel` — discard the current unfinished booking.
- `/admin` — show upcoming appointments to an ID in `ADMIN_IDS`.
