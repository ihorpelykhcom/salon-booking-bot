import { InlineKeyboard } from 'grammy';
import type { Bot } from 'grammy';
import type { AppConfig, WaitUntilFn } from '../../config/env.ts';
import { formatDateTime } from '../../shared/date-time.ts';
import { escapeHtml } from '../../shared/html.ts';
import { ALL_MENU_LABELS } from '../../shared/menu-labels.ts';
import { notifyAdmins } from '../../shared/notifications.ts';
import { normalizePhone } from '../../shared/phone.ts';
import { safeAnswerCallback, safeEditOrReply } from '../../shared/telegram.ts';
import { mainMenuKeyboard } from '../menu/keyboards.ts';
import { bookingCallback } from './callbacks.ts';
import { phoneKeyboard } from './keyboards.ts';
import type { BookingService } from './types.ts';
import type { BookingViews } from './views.ts';

export interface ConfirmationHandlerDeps {
  bookingService: BookingService;
  views: BookingViews;
  config: AppConfig;
  waitUntil?: WaitUntilFn;
}

export function registerConfirmationHandlers(
  bot: Bot,
  { bookingService, views, config, waitUntil }: ConfirmationHandlerDeps,
): void {
  bot.callbackQuery(bookingCallback.editName, async (ctx) => {
    await safeAnswerCallback(ctx);
    const draft = await bookingService.getDraft(ctx.from.id);
    if (!draft?.starts_at) {
      await safeEditOrReply(ctx, 'Сеанс запису завершився. Почніть знову: /start');
      return;
    }
    await bookingService.saveDraft(ctx.from.id, { step: 'edit_name' });
    await safeEditOrReply(ctx, '✏️ Введіть нове ім’я текстом:');
  });

  bot.callbackQuery(bookingCallback.editPhone, async (ctx) => {
    await safeAnswerCallback(ctx);
    const draft = await bookingService.getDraft(ctx.from.id);
    if (!draft?.starts_at) {
      await safeEditOrReply(ctx, 'Сеанс запису завершився. Почніть знову: /start');
      return;
    }
    await bookingService.saveDraft(ctx.from.id, { step: 'edit_phone' });
    await ctx.reply('📱 Надішліть новий номер телефону або поділіться контактом.', { reply_markup: phoneKeyboard() });
  });

  bot.on('message:contact', async (ctx, next) => {
    if (!ctx.from) return next();
    const draft = await bookingService.getDraft(ctx.from.id);
    if (!draft?.starts_at || !draft.step || !['phone', 'edit_phone'].includes(draft.step)) return next();

    const contact = ctx.message.contact;
    if (contact.user_id && contact.user_id !== ctx.from.id) {
      await ctx.reply('Поділіться власним номером або введіть його вручну.');
      return;
    }

    const phone = normalizePhone(contact.phone_number);
    if (!phone) {
      await ctx.reply('Не вдалося розпізнати номер. Введіть номер у форматі +380XXXXXXXXX.');
      return;
    }

    const nextStep = draft.client_name ? 'confirm' : 'name';
    const updated = await bookingService.saveDraft(ctx.from.id, { phone, step: nextStep });
    if (nextStep === 'name') {
      await ctx.reply('👤 Як вас звати? Введіть ім’я текстом.', { reply_markup: { remove_keyboard: true } });
      return;
    }
    await ctx.reply('Номер збережено ✅', { reply_markup: mainMenuKeyboard() });
    await views.showConfirmation(ctx, updated, { edit: false });
  });

  bot.on('message:text', async (ctx, next) => {
    if (!ctx.from) return next();
    if (ALL_MENU_LABELS.includes(ctx.message.text) || ctx.message.text.startsWith('/')) return next();

    const draft = await bookingService.getDraft(ctx.from.id);
    if (!draft?.starts_at) return next();

    if (draft.step === 'name' || draft.step === 'edit_name') {
      const name = ctx.message.text.trim().slice(0, 80);
      if (name.length < 2) {
        await ctx.reply('Введіть ім’я довжиною щонайменше 2 символи.');
        return;
      }
      const nextStep = draft.phone ? 'confirm' : 'phone';
      const updated = await bookingService.saveDraft(ctx.from.id, { name, step: nextStep });
      if (nextStep === 'confirm') {
        await views.showConfirmation(ctx, updated, { edit: false });
        return;
      }
      await ctx.reply('📱 Надішліть номер телефону або поділіться контактом.', { reply_markup: phoneKeyboard() });
      return;
    }

    if (draft.step === 'phone' || draft.step === 'edit_phone') {
      const phone = normalizePhone(ctx.message.text);
      if (!phone) {
        await ctx.reply('Не вдалося розпізнати номер. Введіть номер, наприклад +380671234567 або 0671234567.');
        return;
      }
      const updated = await bookingService.saveDraft(ctx.from.id, { phone, step: 'confirm' });
      await ctx.reply('Номер збережено ✅', { reply_markup: mainMenuKeyboard() });
      await views.showConfirmation(ctx, updated, { edit: false });
      return;
    }

    await next();
  });

  bot.command('cancel', async (ctx) => {
    if (!ctx.from) return;
    await bookingService.clearDraft(ctx.from.id);
    await ctx.reply('Незавершений запис скасовано.', { reply_markup: mainMenuKeyboard() });
  });

  bot.callbackQuery(bookingCallback.discard, async (ctx) => {
    await safeAnswerCallback(ctx);
    await bookingService.clearDraft(ctx.from.id);
    await safeEditOrReply(ctx, 'Запис скасовано.');
  });

  bot.callbackQuery(bookingCallback.confirm, async (ctx) => {
    await safeAnswerCallback(ctx);
    const draft = await bookingService.getDraft(ctx.from.id);
    if (!draft?.starts_at || !draft.client_name || !draft.phone) {
      await safeEditOrReply(ctx, 'Сеанс запису завершився. Почніть знову: /start');
      return;
    }

    const result = await bookingService.confirmAppointment(draft);
    if (!result.ok) {
      if (result.reason === 'client_conflict') {
        await safeEditOrReply(ctx, '⚠️ У вас уже є інший запис на цей час. Оберіть інший слот.', {
          reply_markup: new InlineKeyboard().text('← Обрати інший час', bookingCallback.backToDates),
        });
        return;
      }
      if (result.reason === 'deadline') {
        await safeEditOrReply(
          ctx,
          `Перенесення можливе не пізніше ніж за ${config.cancelDeadlineHours} год. Зв’яжіться з нами: ${config.salonPhone}`,
        );
        return;
      }
      if (result.reason === 'unavailable' || result.reason === 'not_found') {
        await safeEditOrReply(ctx, 'Послуга, майстер або запис більше недоступні. Почніть спочатку: /start');
        return;
      }
      await safeEditOrReply(ctx, 'На жаль, цей час щойно зайняли. Оберіть інший 🙏', {
        reply_markup: new InlineKeyboard().text('← Обрати інший час', bookingCallback.backToDates),
      });
      return;
    }

    const startsAt = formatDateTime(draft.starts_at, config.timeZone);
    const icsKeyboard = new InlineKeyboard().text('📆 Додати в календар', `ics:${result.id}`);
    if (result.rescheduled) {
      const prevFormatted = formatDateTime(result.previousStartsAt, config.timeZone);
      await safeEditOrReply(
        ctx,
        `✅ <b>Запис #${result.id} перенесено!</b>\n\n💇 ${escapeHtml(result.service.name)}\n👩‍🎨 ${escapeHtml(result.master.name)}\n📅 Новий час: ${escapeHtml(startsAt)}\n📍 ${escapeHtml(config.salonAddress)}`,
        { parse_mode: 'HTML', reply_markup: icsKeyboard },
      );
      await notifyAdmins(
        ctx.api,
        config.adminIds,
        `🔄 Перенесення запису #${result.id}: ${result.service.name}, ${result.master.name}\nБуло: ${prevFormatted}\nСтало: ${startsAt}\nКлієнт: ${draft.client_name} · ${draft.phone}`,
        { waitUntil },
      );
      return;
    }

    await safeEditOrReply(
      ctx,
      `✅ <b>Ви записані!</b>\n\n💇 ${escapeHtml(result.service.name)} · ${result.service.price} грн\n👩‍🎨 ${escapeHtml(result.master.name)}\n📅 ${escapeHtml(startsAt)}\n📍 ${escapeHtml(config.salonAddress)}`,
      { parse_mode: 'HTML', reply_markup: icsKeyboard },
    );
    await notifyAdmins(
      ctx.api,
      config.adminIds,
      `🆕 Новий запис #${result.id}: ${result.service.name}, ${result.master.name}, ${startsAt} · ${draft.client_name} · ${draft.phone}`,
      { waitUntil },
    );
  });
}
