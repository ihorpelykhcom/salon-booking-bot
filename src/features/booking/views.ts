import { InlineKeyboard } from 'grammy';
import type { Context } from 'grammy';
import type { AppConfig } from '../../config/env.ts';
import { formatCalendarDate, formatDateTime, getDateKeyOffset, getLocalDateKey } from '../../shared/date-time.ts';
import { escapeHtml } from '../../shared/html.ts';
import { safeEditOrReply } from '../../shared/telegram.ts';
import { mainMenuKeyboard } from '../menu/keyboards.ts';
import { bookingCallback } from './callbacks.ts';
import { confirmationKeyboard, dateKeyboard, serviceKeyboard, timeKeyboard } from './keyboards.ts';
import type { BookingDraft, BookingService } from './types.ts';

export interface BookingViews {
  showServiceSelection(ctx: Context, options?: { edit?: boolean }): Promise<void>;
  showDateSelection(ctx: Context, draft: BookingDraft, options?: { edit?: boolean }): Promise<void>;
  showSlotSelection(
    ctx: Context,
    draft: BookingDraft,
    dateKey: string,
    page?: number,
    options?: { edit?: boolean },
  ): Promise<void>;
  showConfirmation(ctx: Context, draft: BookingDraft, options?: { edit?: boolean }): Promise<void>;
}

export function createBookingViews(
  bookingService: BookingService,
  config: Pick<AppConfig, 'timeZone' | 'maxDaysAhead' | 'salonAddress'>,
): BookingViews {
  return {
    async showServiceSelection(ctx, { edit = false } = {}) {
      const services = await bookingService.listServices();
      if (!services.length) {
        await safeEditOrReply(ctx, 'Послуги ще не додані. Зверніться до адміністратора.', {
          reply_markup: mainMenuKeyboard(),
        }, { edit: false });
        return;
      }
      await safeEditOrReply(ctx, '💇 <b>Оберіть послугу:</b>', {
        parse_mode: 'HTML',
        reply_markup: serviceKeyboard(services),
      }, { edit });
    },

    async showDateSelection(ctx, draft, { edit = true } = {}) {
      if (!draft.service_id) {
        await safeEditOrReply(ctx, 'Сеанс запису завершився. Почніть запис спочатку: /start', {}, { edit });
        return;
      }
      const selectedMasterId = draft.any_master ? null : draft.master_id;
      const dates = await bookingService.getAvailableDates(draft.service_id, selectedMasterId, {
        excludeAppointmentId: draft.reschedule_appointment_id || null,
      });
      const isReschedule = Boolean(draft.reschedule_appointment_id);
      const title = isReschedule ? '🔄 <b>Оберіть нову дату для перенесення:</b>' : '📅 <b>Оберіть дату:</b>';
      const backCallback = isReschedule ? bookingCallback.discard : bookingCallback.backToMasters;
      await safeEditOrReply(ctx, title, {
        parse_mode: 'HTML',
        reply_markup: dateKeyboard(dates, { backCallback }),
      }, { edit });
    },

    async showSlotSelection(ctx, draft, dateKey, page = 0, { edit = true } = {}) {
      if (!draft.service_id) {
        await safeEditOrReply(ctx, 'Сеанс запису завершився. Почніть запис спочатку: /start', {}, { edit });
        return;
      }
      const firstDate = getDateKeyOffset(0, config.timeZone);
      const lastDate = getDateKeyOffset(config.maxDaysAhead, config.timeZone);
      if (dateKey < firstDate || dateKey > lastDate) {
        await safeEditOrReply(ctx, 'Ця дата більше недоступна. Оберіть іншу дату:', {
          reply_markup: new InlineKeyboard().text('← До дат', bookingCallback.backToDates),
        }, { edit });
        return;
      }

      const service = await bookingService.findService(draft.service_id);
      if (!service) {
        await safeEditOrReply(ctx, 'Послуга більше недоступна. Почніть запис спочатку.', {}, { edit });
        return;
      }

      const selectedMasterId = draft.any_master ? null : draft.master_id;
      const slots = await bookingService.getSlotsForDate(draft.service_id, selectedMasterId, dateKey, {
        excludeAppointmentId: draft.reschedule_appointment_id || null,
      });

      if (!slots.length) {
        const masterPart = selectedMasterId ?? 0;
        await safeEditOrReply(ctx, `На <b>${escapeHtml(formatCalendarDate(dateKey))}</b> вільного часу немає. Оберіть інший день або підпишіться на сповіщення.`, {
          parse_mode: 'HTML',
          reply_markup: new InlineKeyboard()
            .text('🔔 Повідомити, якщо звільниться', `wl:${draft.service_id}:${masterPart}:${dateKey}`)
            .row()
            .text('← Обрати іншу дату', bookingCallback.backToDates),
        }, { edit });
        return;
      }

      await safeEditOrReply(ctx, `🕒 <b>Оберіть час на ${escapeHtml(formatCalendarDate(dateKey))}:</b>`, {
        parse_mode: 'HTML',
        reply_markup: timeKeyboard(slots, Boolean(draft.any_master), { dateKey, page }),
      }, { edit });
    },

    async showConfirmation(ctx, draft, { edit = false } = {}) {
      if (!draft.service_id || !draft.master_id || !draft.starts_at) {
        await safeEditOrReply(ctx, 'Сеанс запису завершився. Почніть запис спочатку: /start', {}, { edit });
        return;
      }
      const service = await bookingService.findService(draft.service_id);
      const master = await bookingService.findMaster(draft.master_id);
      if (!service || !master) {
        await safeEditOrReply(ctx, 'Послуга або майстер більше недоступні. Почніть запис спочатку.', {}, { edit });
        return;
      }

      const dateKey = getLocalDateKey(new Date(draft.starts_at), config.timeZone);
      const isReschedule = Boolean(draft.reschedule_appointment_id);
      const header = isReschedule ? '🔄 <b>Підтвердіть перенесення запису:</b>' : '📋 <b>Перевірте деталі запису:</b>';
      const text = [
        header,
        '',
        `💇 ${escapeHtml(service.name)} · ${service.duration_min} хв · ${service.price} грн`,
        `👩‍🎨 Майстер: ${escapeHtml(master.name)}`,
        `📅 ${escapeHtml(formatDateTime(draft.starts_at, config.timeZone))}`,
        `👤 Клієнт: ${escapeHtml(draft.client_name ?? '')}`,
        `📱 Телефон: ${escapeHtml(draft.phone ?? '')}`,
        `📍 ${escapeHtml(config.salonAddress)}`,
      ].join('\n');

      await safeEditOrReply(ctx, text, {
        parse_mode: 'HTML',
        reply_markup: confirmationKeyboard({ dateKey, isReschedule }),
      }, { edit });
    },
  };
}
