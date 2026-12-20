import { InlineKeyboard, Keyboard } from 'grammy';
import { formatCalendarDate } from '../../shared/date-time.ts';
import { bookingCallback } from './callbacks.ts';
import type { BookingSlot, DateAvailability, MasterItem, ServiceItem } from './types.ts';

export function serviceKeyboard(services: readonly ServiceItem[]): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  for (const service of services) {
    keyboard
      .text(`${service.name} · ${service.duration_min} хв · ${service.price} грн`, bookingCallback.service(service.id))
      .row();
  }
  return keyboard;
}

export function masterKeyboard(masters: readonly MasterItem[]): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  for (const master of masters) {
    const ratingText = master.review_count && master.avg_rating
      ? ` · ⭐ ${master.avg_rating} (${master.review_count})`
      : '';
    keyboard.text(`${master.name}${ratingText}`, bookingCallback.master(master.id)).row();
  }
  if (masters.length > 1) {
    keyboard.text('✨ Будь-який майстер', bookingCallback.anyMaster).row();
  }
  keyboard.text('← До послуг', bookingCallback.backToServices);
  return keyboard;
}

export function dateKeyboard(
  dates: readonly DateAvailability[],
  { backCallback = bookingCallback.backToMasters }: { backCallback?: string | null } = {},
): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  let columns = 0;
  for (const { dateKey, available } of dates) {
    const label = formatCalendarDate(dateKey);
    keyboard.text(
      available ? label : `— ${label}`,
      available ? bookingCallback.day(dateKey) : bookingCallback.unavailable,
    );
    if (++columns % 3 === 0) keyboard.row();
  }
  if (columns % 3 !== 0) keyboard.row();
  if (backCallback) {
    keyboard.text('← Назад', backCallback);
  }
  return keyboard;
}

export function timeKeyboard(
  slots: readonly BookingSlot[],
  anyMasterSelected: boolean,
  { dateKey, page = 0, pageSize = 18 }: { dateKey: string; page?: number; pageSize?: number },
): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  const totalPages = Math.max(1, Math.ceil(slots.length / pageSize));
  const safePage = Math.min(Math.max(0, page), totalPages - 1);
  const pageSlots = slots.slice(safePage * pageSize, (safePage + 1) * pageSize);
  const perRow = anyMasterSelected ? 2 : 3;

  let columns = 0;
  for (const slot of pageSlots) {
    const shortMaster = slot.masterName.split(' ')[0];
    const label = anyMasterSelected ? `${slot.label} · ${shortMaster}` : slot.label;
    keyboard.text(label, bookingCallback.slot(slot.masterId, slot.startsAt));
    if (++columns % perRow === 0) keyboard.row();
  }
  if (columns % perRow !== 0) keyboard.row();

  if (totalPages > 1) {
    if (safePage > 0) {
      keyboard.text('◀️ Раніше', bookingCallback.dayPage(dateKey, safePage - 1));
    }
    if (safePage < totalPages - 1) {
      keyboard.text('Пізніше ▶️', bookingCallback.dayPage(dateKey, safePage + 1));
    }
    keyboard.row();
  }

  keyboard.text('← До дат', bookingCallback.backToDates);
  return keyboard;
}

export function phoneKeyboard(): Keyboard {
  return new Keyboard().requestContact('📱 Поділитися номером').resized().oneTime();
}

export function confirmationKeyboard({
  dateKey,
  isReschedule = false,
}: { dateKey?: string; isReschedule?: boolean } = {}): InlineKeyboard {
  const keyboard = new InlineKeyboard()
    .text('✅ Підтвердити', bookingCallback.confirm)
    .text('❌ Скасувати', bookingCallback.discard)
    .row();

  if (!isReschedule) {
    keyboard
      .text('✏️ Змінити ім’я', bookingCallback.editName)
      .text('📱 Змінити телефон', bookingCallback.editPhone)
      .row();
  }

  if (dateKey) {
    keyboard.text('← Змінити час', bookingCallback.backToSlots(dateKey));
  }
  return keyboard;
}
