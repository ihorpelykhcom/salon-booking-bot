import { InlineKeyboard } from 'grammy';
import type { Context } from 'grammy';
import type { AppConfig } from '../../config/env.ts';
import { formatDateTime } from '../../shared/date-time.ts';
import { escapeHtml } from '../../shared/html.ts';
import { safeEditOrReply } from '../../shared/telegram.ts';
import type { AdminService, AppointmentFilter, AppointmentStatus } from './types.ts';

export const STATUS_LABELS: Readonly<Record<AppointmentStatus, string>> = Object.freeze({
  pending: '⏳ очікує',
  confirmed: '✅ підтверджено',
  done: '🏁 завершено',
  cancelled: '❌ скасовано',
  no_show: '🚫 не з’явився',
});

const FILTER_LABELS: Readonly<Record<AppointmentFilter, string>> = {
  upcoming: 'Майбутні',
  all: 'Усі',
  done: 'Завершені',
  cancelled: 'Скасовані',
};

const PAGE_SIZE = 8;

function mainAdminKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text('📅 Записи', 'salon_admin:appointments:upcoming:0')
    .text('📊 Аналітика', 'salon_admin:analytics')
    .row()
    .text('💇 Послуги', 'salon_admin:services')
    .text('👩‍🎨 Майстри', 'salon_admin:masters')
    .row()
    .text('🔄 Оновити', 'salon_admin:overview');
}

export interface AdminViews {
  renderOverview(ctx: Context, options?: { edit?: boolean }): Promise<void>;
  renderAnalytics(ctx: Context, options?: { edit?: boolean }): Promise<void>;
  renderAppointments(ctx: Context, filter?: AppointmentFilter, page?: number, options?: { edit?: boolean }): Promise<void>;
  renderAppointmentDetail(
    ctx: Context,
    appointmentId: number,
    filter?: AppointmentFilter,
    backPage?: number,
    options?: { edit?: boolean },
  ): Promise<void>;
}

export function createAdminViews(
  adminService: AdminService,
  config: Pick<AppConfig, 'timeZone'>,
): AdminViews {
  return {
    async renderOverview(ctx, { edit = false } = {}) {
      const overview = await adminService.getOverview();
      const lines = overview.recentAppointments.map((item) => {
        const status = STATUS_LABELS[item.status] || item.status;
        return `#${item.id} · ${escapeHtml(formatDateTime(item.starts_at, config.timeZone))} · ${escapeHtml(item.service_name)} · ${escapeHtml(item.master_name)} · ${status}`;
      });
      const text = [
        '🛠 <b>Панель адміністратора</b>',
        `Активних послуг: <b>${overview.activeServices}</b> · майстрів: <b>${overview.activeMasters}</b> · активних записів: <b>${overview.upcomingAppointments}</b>`,
        '',
        ...(lines.length ? lines : ['Найближчих записів поки немає.']),
        '',
        'Оберіть розділ кнопками нижче.',
      ].join('\n');
      await safeEditOrReply(ctx, text, { parse_mode: 'HTML', reply_markup: mainAdminKeyboard() }, { edit });
    },

    async renderAnalytics(ctx, { edit = true } = {}) {
      const stats = await adminService.getAnalytics();
      const text = [
        '📊 <b>Аналітика салону</b>',
        '',
        `⏳ Активні (майбутні): <b>${stats.upcomingCount}</b>`,
        `🏁 Завершені: <b>${stats.doneCount}</b>`,
        `❌ Скасовані: <b>${stats.cancelledCount}</b>`,
        `🚫 Не з’явилися: <b>${stats.noShowCount}</b>`,
        `💰 Виручка (завершені): <b>${stats.revenue} грн</b>`,
      ].join('\n');
      await safeEditOrReply(ctx, text, {
        parse_mode: 'HTML',
        reply_markup: new InlineKeyboard()
          .text('🔄 Оновити', 'salon_admin:analytics')
          .text('← Меню', 'salon_admin:overview'),
      }, { edit });
    },

    async renderAppointments(ctx, filter = 'upcoming', page = 0, { edit = true } = {}) {
      const { total, page: safePage, totalPages, items } = await adminService.listAppointmentsPage(
        filter,
        page,
        PAGE_SIZE,
      );
      const lines = items.map((item) => {
        const status = STATUS_LABELS[item.status] || item.status;
        const clientCheck = item.confirmed_by_client_at ? ' 👍' : '';
        return `<b>#${item.id}</b> · ${escapeHtml(formatDateTime(item.starts_at, config.timeZone))}\n${escapeHtml(item.service_name)} · ${escapeHtml(item.master_name)} · ${status}${clientCheck}\n${escapeHtml(item.client_name)} · ${escapeHtml(item.client_phone)}`;
      });
      const header = `📅 <b>Записи (${FILTER_LABELS[filter]})</b> (${total}) · стор. ${safePage + 1}/${totalPages}`;
      const text = `${header}\n\n${lines.length ? lines.join('\n\n') : 'Записів поки немає.'}`;

      const keyboard = new InlineKeyboard();
      (['upcoming', 'all', 'done', 'cancelled'] as const).forEach((f) => {
        keyboard.text(f === filter ? `• ${FILTER_LABELS[f]}` : FILTER_LABELS[f], `salon_admin:appointments:${f}:0`);
      });
      keyboard.row();

      let cols = 0;
      for (const item of items) {
        keyboard.text(`#${item.id}`, `salon_admin:appt:${item.id}:${filter}:${safePage}`);
        if (++cols % 4 === 0) keyboard.row();
      }
      if (cols % 4 !== 0) keyboard.row();

      if (totalPages > 1) {
        if (safePage > 0) keyboard.text('◀️ Назад', `salon_admin:appointments:${filter}:${safePage - 1}`);
        if (safePage < totalPages - 1) keyboard.text('Далі ▶️', `salon_admin:appointments:${filter}:${safePage + 1}`);
        keyboard.row();
      }
      keyboard
        .text('🔄 Оновити', `salon_admin:appointments:${filter}:${safePage}`)
        .text('← Меню', 'salon_admin:overview');

      await safeEditOrReply(ctx, text, { parse_mode: 'HTML', reply_markup: keyboard }, { edit });
    },

    async renderAppointmentDetail(ctx, appointmentId, filter = 'upcoming', backPage = 0, { edit = true } = {}) {
      const item = await adminService.findAppointmentById(appointmentId);
      if (!item) {
        await safeEditOrReply(ctx, 'Запис не знайдено.', {
          reply_markup: new InlineKeyboard().text('← До записів', `salon_admin:appointments:${filter}:${backPage}`),
        }, { edit });
        return;
      }
      const status = STATUS_LABELS[item.status] || item.status;
      const text = [
        `📋 <b>Запис #${item.id}</b> (${status})`,
        '',
        `💇 ${escapeHtml(item.service_name)} · ${item.service_price} грн`,
        `👩‍🎨 Майстер: ${escapeHtml(item.master_name)}`,
        `📅 ${escapeHtml(formatDateTime(item.starts_at, config.timeZone))}`,
        `👤 ${escapeHtml(item.client_name)} · ${escapeHtml(item.client_phone)}`,
        item.confirmed_by_client_at ? '👍 Клієнт підтвердив візит' : '',
        item.client_notes ? `📝 Нотатка: ${escapeHtml(item.client_notes)}` : '',
      ].filter(Boolean).join('\n');

      const keyboard = new InlineKeyboard();
      if (item.status === 'pending' || item.status === 'confirmed') {
        keyboard
          .text('🏁 Завершено', `salon_admin:status:${item.id}:done:${filter}:${backPage}`)
          .text('🚫 Не з’явився', `salon_admin:status:${item.id}:no_show:${filter}:${backPage}`)
          .row()
          .text('❌ Скасувати запис', `salon_admin:status:${item.id}:cancelled:${filter}:${backPage}`)
          .row();
      }
      keyboard
        .text('📝 Нотатка про клієнта', `salon_admin:note:${item.id}:${filter}:${backPage}`)
        .row()
        .text('← До записів', `salon_admin:appointments:${filter}:${backPage}`);

      await safeEditOrReply(ctx, text, { parse_mode: 'HTML', reply_markup: keyboard }, { edit });
    },
  };
}
