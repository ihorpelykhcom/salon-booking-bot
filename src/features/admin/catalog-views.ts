import { InlineKeyboard } from 'grammy';
import type { Context } from 'grammy';
import type { AppConfig } from '../../config/env.ts';
import { formatCalendarDate, getDateKeyOffset } from '../../shared/date-time.ts';
import { escapeHtml } from '../../shared/html.ts';
import { safeEditOrReply } from '../../shared/telegram.ts';
import type { AdminService } from './types.ts';

export interface AdminCatalogViews {
  renderServices(ctx: Context, options?: { edit?: boolean }): Promise<void>;
  renderServiceEdit(ctx: Context, serviceId: number, options?: { edit?: boolean }): Promise<void>;
  renderMasters(ctx: Context, options?: { edit?: boolean }): Promise<void>;
  renderMasterDaysOff(ctx: Context, masterId: number, options?: { edit?: boolean }): Promise<void>;
}

export function createAdminCatalogViews(
  adminService: AdminService,
  config: Pick<AppConfig, 'timeZone'>,
): AdminCatalogViews {
  return {
    async renderServices(ctx, { edit = true } = {}) {
      const services = await adminService.listServices();
      const lines = services.map(
        (item) => `${item.active ? '🟢' : '⚪️'} <b>${escapeHtml(item.name)}</b> — ${item.duration_min} хв, ${item.price} грн`,
      );
      const text = `💇 <b>Послуги</b> (натисніть для редагування)\n\n${lines.length ? lines.join('\n') : 'Послуг ще не додано.'}`;
      const keyboard = new InlineKeyboard();
      for (const item of services) {
        keyboard.text(`${item.active ? '🟢' : '⚪️'} ${item.name}`, `salon_admin:svc:${item.id}`).row();
      }
      keyboard.text('← Меню', 'salon_admin:overview');
      await safeEditOrReply(ctx, text, { parse_mode: 'HTML', reply_markup: keyboard }, { edit });
    },

    async renderServiceEdit(ctx, serviceId, { edit = true } = {}) {
      const service = await adminService.findService(serviceId);
      if (!service) {
        await safeEditOrReply(ctx, 'Послугу не знайдено.', {
          reply_markup: new InlineKeyboard().text('← До послуг', 'salon_admin:services'),
        }, { edit });
        return;
      }
      const text = [
        `💇 <b>${escapeHtml(service.name)}</b>`,
        `Статус: <b>${service.active ? '🟢 Активна' : '⚪️ Неактивна'}</b>`,
        `Ціна: <b>${service.price} грн</b>`,
        `Тривалість: <b>${service.duration_min} хв</b>`,
      ].join('\n');

      const keyboard = new InlineKeyboard()
        .text(service.active ? '⏸ Вимкнути' : '▶️ Увімкнути', `salon_admin:toggle_svc:${service.id}`)
        .row()
        .text('-100 грн', `salon_admin:svc_p:${service.id}:-100`)
        .text('-50 грн', `salon_admin:svc_p:${service.id}:-50`)
        .text('+50 грн', `salon_admin:svc_p:${service.id}:50`)
        .text('+100 грн', `salon_admin:svc_p:${service.id}:100`)
        .row()
        .text('-30 хв', `salon_admin:svc_d:${service.id}:-30`)
        .text('-15 хв', `salon_admin:svc_d:${service.id}:-15`)
        .text('+15 хв', `salon_admin:svc_d:${service.id}:15`)
        .text('+30 хв', `salon_admin:svc_d:${service.id}:30`)
        .row()
        .text('← До послуг', 'salon_admin:services');

      await safeEditOrReply(ctx, text, { parse_mode: 'HTML', reply_markup: keyboard }, { edit });
    },

    async renderMasters(ctx, { edit = true } = {}) {
      const masters = await adminService.listMasters();
      const lines = masters.map((item) => {
        const rating = item.review_count && item.avg_rating
          ? ` · ⭐ ${item.avg_rating} (${item.review_count})`
          : '';
        return `${item.active ? '🟢' : '⚪️'} <b>${escapeHtml(item.name)}</b>${rating}`;
      });
      const text = `👩‍🎨 <b>Майстри</b>\n\n${lines.length ? lines.join('\n') : 'Майстрів ще не додано.'}`;
      const keyboard = new InlineKeyboard();
      for (const item of masters) {
        keyboard
          .text(`${item.active ? '🟢' : '⚪️'} ${item.name}`, `salon_admin:toggle_mst:${item.id}`)
          .text('📅 Вихідні', `salon_admin:days_off:${item.id}`)
          .row();
      }
      keyboard.text('← Меню', 'salon_admin:overview');
      await safeEditOrReply(ctx, text, { parse_mode: 'HTML', reply_markup: keyboard }, { edit });
    },

    async renderMasterDaysOff(ctx, masterId, { edit = true } = {}) {
      const today = getDateKeyOffset(0, config.timeZone);
      const daysOffList = await adminService.listMasterDaysOff(masterId, today);
      const daysOff = new Set(daysOffList);
      const text = [
        `📅 <b>Вихідні майстра #${masterId}</b>`,
        'Натисніть на дату, щоб позначити/зняти вихідний (🏖 = вихідний):',
      ].join('\n');

      const keyboard = new InlineKeyboard();
      for (let i = 0; i < 14; i += 1) {
        const dateKey = getDateKeyOffset(i, config.timeZone);
        const label = formatCalendarDate(dateKey);
        keyboard.text(daysOff.has(dateKey) ? `🏖 ${label}` : label, `salon_admin:dayoff:${masterId}:${dateKey}`);
        if ((i + 1) % 2 === 0) keyboard.row();
      }
      keyboard.text('← До майстрів', 'salon_admin:masters');
      await safeEditOrReply(ctx, text, { parse_mode: 'HTML', reply_markup: keyboard }, { edit });
    },
  };
}
