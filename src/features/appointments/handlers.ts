import { InlineKeyboard, InputFile } from 'grammy';
import type { Bot, Context } from 'grammy';
import type { AppConfig, WaitUntilFn } from '../../config/env.ts';
import { formatDateTime } from '../../shared/date-time.ts';
import { escapeHtml } from '../../shared/html.ts';
import { buildAppointmentIcs } from '../../shared/ics.ts';
import { MENU_LABELS } from '../../shared/menu-labels.ts';
import { notifyAdmins } from '../../shared/notifications.ts';
import { safeAnswerCallback, safeEditOrReply } from '../../shared/telegram.ts';
import type { BookingDraft, BookingService } from '../booking/types.ts';
import { mainMenuKeyboard } from '../menu/keyboards.ts';
import type { WaitlistService } from '../waitlist/service.ts';
import type { AppointmentService } from './types.ts';

export interface RegisterAppointmentHandlersDeps {
  appointmentService: AppointmentService;
  bookingService: BookingService;
  waitlistService?: WaitlistService;
  showDateSelection: (ctx: Context, draft: BookingDraft, options?: { edit?: boolean }) => Promise<void>;
  config: AppConfig;
  waitUntil?: WaitUntilFn;
}

export function registerAppointmentHandlers(bot: Bot, deps: RegisterAppointmentHandlersDeps): void {
  const { appointmentService, bookingService, waitlistService, showDateSelection, config, waitUntil } = deps;

  async function renderUpcomingAppointments(ctx: Context, edit = false): Promise<void> {
    if (!ctx.from) return;
    const appointments = await appointmentService.listUpcoming(ctx.from.id);
    if (!appointments.length) {
      await safeEditOrReply(ctx, 'У вас немає майбутніх записів.', {
        reply_markup: edit ? undefined : mainMenuKeyboard(),
      }, { edit });
      return;
    }
    const lines = ['📅 <b>Ваші майбутні записи:</b>', ''];
    const keyboard = new InlineKeyboard();
    appointments.forEach((a, i) => {
      const mark = a.confirmed_by_client_at ? ' · ✅ підтверджено' : '';
      lines.push(
        `<b>${i + 1}. ${escapeHtml(a.service_name)}</b> (${a.service_price} грн)`,
        `👩‍🎨 ${escapeHtml(a.master_name)} · ${escapeHtml(formatDateTime(a.starts_at, config.timeZone))}${mark}`,
        '',
      );
      keyboard
        .text(`🔄 Перенести #${i + 1}`, `reschedule:${a.id}`)
        .text(`❌ Скасувати #${i + 1}`, `cancel_ask:${a.id}`)
        .text('📆 .ics', `ics:${a.id}`)
        .row();
    });
    await safeEditOrReply(ctx, lines.join('\n').trim(), { parse_mode: 'HTML', reply_markup: keyboard }, { edit });
  }

  bot.hears(MENU_LABELS.MY_APPOINTMENTS, (ctx) => renderUpcomingAppointments(ctx, false));
  bot.callbackQuery('my_appts', async (ctx) => {
    await safeAnswerCallback(ctx);
    await renderUpcomingAppointments(ctx, true);
  });

  bot.callbackQuery(/^ics:(\d+)$/, async (ctx) => {
    const check = await appointmentService.checkCancelEligibility(Number(ctx.match[1]), ctx.from.id);
    if (!check.ok && check.reason === 'not_found') {
      await safeAnswerCallback(ctx, { text: 'Запис не знайдено або вже не активний.' });
      return;
    }
    const { appointment: a } = check;
    const ics = buildAppointmentIcs({
      id: a.id, serviceName: a.service_name, masterName: a.master_name,
      startsAt: a.starts_at, endsAt: a.ends_at, location: config.salonAddress,
    });
    await safeAnswerCallback(ctx, { text: 'Надсилаю файл календаря…' });
    await ctx.replyWithDocument(
      new InputFile(new TextEncoder().encode(ics), `appointment-${a.id}.ics`),
      { caption: `📆 ${a.service_name} — ${formatDateTime(a.starts_at, config.timeZone)}` },
    );
  });

  bot.callbackQuery(/^cancel_ask:(\d+)$/, async (ctx) => {
    await safeAnswerCallback(ctx);
    const check = await appointmentService.checkCancelEligibility(Number(ctx.match[1]), ctx.from.id);
    if (!check.ok && check.reason === 'not_found') {
      await safeEditOrReply(ctx, 'Запис не знайдено або він уже не активний.', {
        reply_markup: new InlineKeyboard().text('← До моїх записів', 'my_appts'),
      });
      return;
    }
    if (!check.ok && check.reason === 'deadline') {
      await safeEditOrReply(
        ctx,
        `Скасування можливе не пізніше ніж за ${config.cancelDeadlineHours} год.\nЗв’яжіться з нами: ${escapeHtml(config.salonPhone)}`,
        { parse_mode: 'HTML', reply_markup: new InlineKeyboard().text('← До моїх записів', 'my_appts') },
      );
      return;
    }
    const { appointment: a } = check;
    await safeEditOrReply(
      ctx,
      `⚠️ <b>Ви впевнені, що хочете скасувати запис?</b>\n\n💇 ${escapeHtml(a.service_name)}\n👩‍🎨 ${escapeHtml(a.master_name)}\n📅 ${escapeHtml(formatDateTime(a.starts_at, config.timeZone))}`,
      {
        parse_mode: 'HTML',
        reply_markup: new InlineKeyboard().text('✅ Так, скасувати', `cancel_yes:${a.id}`).text('← Назад', 'my_appts'),
      },
    );
  });

  bot.callbackQuery(/^cancel_yes:(\d+)$/, async (ctx) => {
    await safeAnswerCallback(ctx);
    const result = await appointmentService.cancel(Number(ctx.match[1]), ctx.from.id);
    if (!result.ok && result.reason === 'not_found') {
      await safeEditOrReply(ctx, 'Запис не знайдено або він уже не активний.');
      return;
    }
    if (!result.ok && result.reason === 'deadline') {
      await safeEditOrReply(ctx, `Скасування можливе не пізніше ніж за ${config.cancelDeadlineHours} год. Зв’яжіться з нами: ${config.salonPhone}`);
      return;
    }
    const { appointment: a } = result;
    const when = formatDateTime(a.starts_at, config.timeZone);
    await safeEditOrReply(ctx, `Запис <b>${escapeHtml(a.service_name)}</b> (${escapeHtml(when)}) скасовано ✅`, {
      parse_mode: 'HTML', reply_markup: new InlineKeyboard().text('📅 Мої записи', 'my_appts'),
    });
    await notifyAdmins(
      ctx.api, config.adminIds,
      `❌ Клієнт скасував запис #${a.id}: ${a.service_name}, ${a.master_name}, ${when} · ${a.client_name} · ${a.client_phone}`,
      { waitUntil },
    );
    if (waitlistService) {
      await waitlistService.notifyForCancellation(
        ctx.api,
        { serviceId: a.service_id, masterId: a.master_id, startsAt: a.starts_at, timeZone: config.timeZone },
        { waitUntil },
      );
    }
  });

  bot.callbackQuery(/^reschedule:(\d+)$/, async (ctx) => {
    await safeAnswerCallback(ctx);
    const result = await bookingService.startReschedule(Number(ctx.match[1]), ctx.from.id);
    if (!result.ok && result.reason === 'not_found') {
      await safeEditOrReply(ctx, 'Запис не знайдено або він уже не активний.');
      return;
    }
    if (!result.ok && result.reason === 'deadline') {
      await safeEditOrReply(
        ctx,
        `Перенесення можливе не пізніше ніж за ${config.cancelDeadlineHours} год.\nЗв’яжіться з нами: ${escapeHtml(config.salonPhone)}`,
        { parse_mode: 'HTML', reply_markup: new InlineKeyboard().text('← До моїх записів', 'my_appts') },
      );
      return;
    }
    if (!result.ok) {
      await safeEditOrReply(
        ctx,
        `На жаль, для цього запису перенесення онлайн недоступне. Зв’яжіться з нами: ${escapeHtml(config.salonPhone)}`,
        { parse_mode: 'HTML' },
      );
      return;
    }
    await showDateSelection(ctx, result.draft, { edit: true });
  });

  bot.callbackQuery(/^confirm_visit:(\d+)$/, async (ctx) => {
    const result = await appointmentService.confirmAttendance(Number(ctx.match[1]), ctx.from.id);
    if (!result.ok) {
      await safeAnswerCallback(ctx, { text: 'Запис не знайдено або він уже не активний.' });
      await safeEditOrReply(ctx, 'Запис не знайдено або він уже не активний.');
      return;
    }
    await safeAnswerCallback(ctx, { text: 'Дякуємо! Візит підтверджено ✅' });
    const { appointment: a } = result;
    await safeEditOrReply(
      ctx,
      `✅ <b>Візит підтверджено!</b>\n\n💇 ${escapeHtml(a.service_name)}\n👩‍🎨 ${escapeHtml(a.master_name)}\n📅 ${escapeHtml(formatDateTime(a.starts_at, config.timeZone))}\nЧекаємо на вас!`,
      { parse_mode: 'HTML' },
    );
  });
}
