import { InlineKeyboard } from 'grammy';
import type { Bot, Context } from 'grammy';
import { escapeHtml } from '../../shared/html.ts';
import { MENU_LABELS } from '../../shared/menu-labels.ts';
import { safeAnswerCallback, safeEditOrReply } from '../../shared/telegram.ts';
import { bookingCallback, bookingCallbackPattern, epochMinutesToIso } from './callbacks.ts';
import { masterKeyboard, phoneKeyboard } from './keyboards.ts';
import type { BookingDraft, BookingService } from './types.ts';
import type { BookingViews } from './views.ts';

const EXPIRED_DRAFT_MSG = 'Сеанс запису завершився. Почніть запис спочатку: /start';

export function registerSelectionHandlers(
  bot: Bot,
  bookingService: BookingService,
  views: BookingViews,
): void {
  async function requireDraftWithService(ctx: Context, userId: number): Promise<BookingDraft | null> {
    const draft = await bookingService.getDraft(userId);
    if (!draft?.service_id) {
      await safeEditOrReply(ctx, EXPIRED_DRAFT_MSG);
      return null;
    }
    return draft;
  }

  bot.hears(MENU_LABELS.BOOK, async (ctx) => {
    if (!ctx.from) return;
    await bookingService.clearDraft(ctx.from.id);
    await views.showServiceSelection(ctx, { edit: false });
  });

  bot.callbackQuery(bookingCallback.backToServices, async (ctx) => {
    await safeAnswerCallback(ctx);
    await bookingService.clearDraft(ctx.from.id);
    await views.showServiceSelection(ctx, { edit: true });
  });

  bot.callbackQuery(bookingCallbackPattern.service, async (ctx) => {
    await safeAnswerCallback(ctx);
    const serviceId = Number(ctx.match[1]);
    const service = await bookingService.findService(serviceId);
    if (!service) {
      await safeEditOrReply(ctx, 'Послуга більше недоступна. Оберіть іншу.');
      return;
    }

    const masters = await bookingService.listMasters(serviceId);
    if (!masters.length) {
      await safeEditOrReply(ctx, 'Для цієї послуги поки немає доступних майстрів.', {
        reply_markup: new InlineKeyboard().text('← До послуг', bookingCallback.backToServices),
      });
      return;
    }

    const baseDraft = {
      serviceId,
      anyMaster: false,
      startsAt: null,
      name: null,
      phone: null,
      rescheduleAppointmentId: null,
    };

    if (masters.length === 1) {
      const draft = await bookingService.saveDraft(ctx.from.id, {
        ...baseDraft,
        masterId: masters[0].id,
        step: 'date',
      });
      await views.showDateSelection(ctx, draft, { edit: true });
      return;
    }

    await bookingService.saveDraft(ctx.from.id, { ...baseDraft, masterId: null, step: 'master' });
    await safeEditOrReply(ctx, `👩‍🎨 <b>Оберіть майстра</b> для «${escapeHtml(service.name)}»:`, {
      parse_mode: 'HTML',
      reply_markup: masterKeyboard(masters),
    });
  });

  bot.callbackQuery(bookingCallback.backToMasters, async (ctx) => {
    await safeAnswerCallback(ctx);
    const draft = await bookingService.getDraft(ctx.from.id);
    if (!draft?.service_id) {
      await views.showServiceSelection(ctx, { edit: true });
      return;
    }
    const masters = await bookingService.listMasters(draft.service_id);
    if (masters.length <= 1) {
      await views.showServiceSelection(ctx, { edit: true });
      return;
    }
    const service = await bookingService.findService(draft.service_id);
    await bookingService.saveDraft(ctx.from.id, { step: 'master', startsAt: null });
    await safeEditOrReply(
      ctx,
      `👩‍🎨 <b>Оберіть майстра</b>${service ? ` для «${escapeHtml(service.name)}»` : ''}:`,
      { parse_mode: 'HTML', reply_markup: masterKeyboard(masters) },
    );
  });

  bot.callbackQuery(bookingCallbackPattern.master, async (ctx) => {
    const draft = await bookingService.getDraft(ctx.from.id);
    if (!draft?.service_id) {
      await safeAnswerCallback(ctx);
      await safeEditOrReply(ctx, 'Сеанс запису завершився. Оберіть послугу ще раз.');
      await views.showServiceSelection(ctx, { edit: false });
      return;
    }

    const isAny = ctx.match[1] === 'any';
    const masterId = isAny ? null : Number(ctx.match[1]);
    if (masterId !== null) {
      const linkedMasters = await bookingService.listMasters(draft.service_id);
      if (!linkedMasters.some((m) => m.id === masterId)) {
        await safeAnswerCallback(ctx, { text: 'Цей майстер не надає обрану послугу.' });
        return;
      }
    }
    await safeAnswerCallback(ctx);

    const updated = await bookingService.saveDraft(ctx.from.id, {
      masterId,
      anyMaster: isAny,
      startsAt: null,
      step: 'date',
    });
    await views.showDateSelection(ctx, updated, { edit: true });
  });

  bot.callbackQuery(bookingCallback.unavailable, async (ctx) => {
    await safeAnswerCallback(ctx, { text: 'На цю дату немає вільного часу.' });
  });

  bot.callbackQuery(bookingCallbackPattern.day, async (ctx) => {
    await safeAnswerCallback(ctx);
    const draft = await requireDraftWithService(ctx, ctx.from.id);
    if (!draft) return;
    await bookingService.saveDraft(ctx.from.id, { step: 'time' });
    await views.showSlotSelection(ctx, draft, ctx.match[1], 0, { edit: true });
  });
  bot.callbackQuery(bookingCallbackPattern.dayPage, async (ctx) => {
    await safeAnswerCallback(ctx);
    const draft = await requireDraftWithService(ctx, ctx.from.id);
    if (draft) await views.showSlotSelection(ctx, draft, ctx.match[1], Number(ctx.match[2]), { edit: true });
  });
  bot.callbackQuery(bookingCallback.backToDates, async (ctx) => {
    await safeAnswerCallback(ctx);
    const draft = await requireDraftWithService(ctx, ctx.from.id);
    if (!draft) return;
    const updated = await bookingService.saveDraft(ctx.from.id, {
      masterId: draft.any_master ? null : draft.master_id, startsAt: null, step: 'date',
    });
    await views.showDateSelection(ctx, updated, { edit: true });
  });
  bot.callbackQuery(bookingCallbackPattern.backToSlots, async (ctx) => {
    await safeAnswerCallback(ctx);
    const draft = await requireDraftWithService(ctx, ctx.from.id);
    if (!draft) return;
    const updated = await bookingService.saveDraft(ctx.from.id, {
      masterId: draft.any_master ? null : draft.master_id, startsAt: null, step: 'time',
    });
    await views.showSlotSelection(ctx, updated, ctx.match[1], 0, { edit: true });
  });
  bot.callbackQuery(bookingCallbackPattern.slot, async (ctx) => {
    await safeAnswerCallback(ctx);
    const draft = await requireDraftWithService(ctx, ctx.from.id);
    if (!draft) return;
    const client = draft.client_name && draft.phone
      ? { name: draft.client_name, phone: draft.phone }
      : await bookingService.findClient(ctx.from.id);
    const name = client?.name ?? null;
    const phone = client?.phone ?? null;
    const nextStep = name && phone ? 'confirm' : !name ? 'name' : 'phone';
    const updated = await bookingService.saveDraft(ctx.from.id, {
      masterId: Number(ctx.match[1]), startsAt: epochMinutesToIso(ctx.match[2]), name, phone, step: nextStep,
    });
    if (nextStep === 'confirm') return views.showConfirmation(ctx, updated, { edit: true });
    if (nextStep === 'name') {
      await safeEditOrReply(ctx, '👤 Як вас звати? Введіть ім’я текстом.');
      return;
    }
    await ctx.reply('📱 Надішліть номер телефону або поділіться контактом.', { reply_markup: phoneKeyboard() });
  });
}
