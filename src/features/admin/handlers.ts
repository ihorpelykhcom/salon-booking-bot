import type { Bot, Context } from 'grammy';
import type { AppConfig, WaitUntilFn } from '../../config/env.ts';
import { formatDateTime } from '../../shared/date-time.ts';
import { escapeHtml } from '../../shared/html.ts';
import { safeAnswerCallback } from '../../shared/telegram.ts';
import { sendReviewPrompt } from '../reviews/service.ts';
import type { WaitlistService } from '../waitlist/service.ts';
import { registerAdminCatalogHandlers } from './catalog-handlers.ts';
import type { AdminService, AppointmentFilter, AppointmentStatus } from './types.ts';
import { createAdminViews, STATUS_LABELS } from './views.ts';

export interface RegisterAdminHandlersDeps {
  adminService: AdminService;
  waitlistService?: WaitlistService;
  config: AppConfig;
  waitUntil?: WaitUntilFn;
}

export function registerAdminHandlers(
  bot: Bot,
  { adminService, waitlistService, config, waitUntil }: RegisterAdminHandlersDeps,
): void {
  const isAdmin = (ctx: Context): boolean => config.adminIds.has(String(ctx.from?.id));
  const views = createAdminViews(adminService, config);

  bot.command('admin', async (ctx) => {
    if (!isAdmin(ctx)) {
      await ctx.reply('Команда доступна лише адміністратору.');
      return;
    }
    await views.renderOverview(ctx, { edit: false });
  });

  bot.callbackQuery('salon_admin:overview', async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    await safeAnswerCallback(ctx);
    await views.renderOverview(ctx, { edit: true });
  });

  bot.callbackQuery('salon_admin:analytics', async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    await safeAnswerCallback(ctx);
    await views.renderAnalytics(ctx, { edit: true });
  });

  bot.callbackQuery(/^salon_admin:appointments:(upcoming|all|done|cancelled):(\d+)$/, async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    await safeAnswerCallback(ctx);
    await views.renderAppointments(ctx, ctx.match[1] as AppointmentFilter, Number(ctx.match[2]), { edit: true });
  });

  bot.callbackQuery(/^salon_admin:appt:(\d+):(upcoming|all|done|cancelled):(\d+)$/, async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    await safeAnswerCallback(ctx);
    await views.renderAppointmentDetail(
      ctx,
      Number(ctx.match[1]),
      ctx.match[2] as AppointmentFilter,
      Number(ctx.match[3]),
      { edit: true },
    );
  });

  bot.callbackQuery(/^salon_admin:status:(\d+):(done|no_show|cancelled):(upcoming|all|done|cancelled):(\d+)$/, async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    const appointmentId = Number(ctx.match[1]);
    const status = ctx.match[2] as Extract<AppointmentStatus, 'done' | 'no_show' | 'cancelled'>;
    const filter = ctx.match[3] as AppointmentFilter;
    const backPage = Number(ctx.match[4]);

    const result = await adminService.changeAppointmentStatus(appointmentId, status);
    if (!result.ok) {
      const msg = result.reason === 'invalid_transition'
        ? 'Цей запис уже завершено або скасовано.'
        : 'Запис не знайдено.';
      await safeAnswerCallback(ctx, { text: msg });
      return;
    }

    await safeAnswerCallback(ctx, { text: `Статус оновлено: ${STATUS_LABELS[status]}` });
    const { appointment } = result;

    if (status === 'cancelled' && appointment.telegram_id) {
      const when = formatDateTime(appointment.starts_at, config.timeZone);
      try {
        await ctx.api.sendMessage(
          appointment.telegram_id,
          `⚠️ На жаль, ваш запис на <b>${escapeHtml(appointment.service_name)}</b> (${escapeHtml(when)}) було скасовано адміністратором.\nДля деталей зв’яжіться з нами: ${escapeHtml(config.salonPhone)}`,
          { parse_mode: 'HTML' },
        );
      } catch (error: unknown) {
        console.error(JSON.stringify({ event: 'client_cancellation_notification_failed', appointmentId, error: String(error) }));
      }
      if (waitlistService) {
        await waitlistService.notifyForCancellation(
          ctx.api,
          { serviceId: appointment.service_id, masterId: appointment.master_id, startsAt: appointment.starts_at, timeZone: config.timeZone },
          { waitUntil },
        );
      }
    }

    if (status === 'done' && appointment.telegram_id) {
      await sendReviewPrompt(ctx.api, appointment.telegram_id, appointment.id, appointment.service_name, appointment.master_name);
    }

    await views.renderAppointmentDetail(ctx, appointmentId, filter, backPage, { edit: true });
  });

  bot.callbackQuery(/^salon_admin:note:(\d+):(upcoming|all|done|cancelled):(\d+)$/, async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    await safeAnswerCallback(ctx);
    await ctx.reply(`Введіть нотатку для клієнта (запис #${ctx.match[1]}):`, {
      reply_markup: { force_reply: true },
    });
  });

  bot.on('message:text', async (ctx, next) => {
    if (!isAdmin(ctx)) return next();
    const replyText = ctx.message.reply_to_message?.text ?? '';
    const match = replyText.match(/запис #(\d+)/i);
    if (!match) return next();
    const ok = await adminService.updateClientNotes(Number(match[1]), ctx.message.text);
    await ctx.reply(ok ? `✅ Нотатку збережено для запису #${match[1]}.` : 'Запис не знайдено.');
  });

  registerAdminCatalogHandlers(bot, { adminService, config });
}
