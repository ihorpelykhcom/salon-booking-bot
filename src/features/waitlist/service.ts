import type { Api, Bot } from 'grammy';
import { InlineKeyboard } from 'grammy';
import type { WaitUntilFn } from '../../config/env.ts';
import { formatCalendarDate, getLocalDateKey } from '../../shared/date-time.ts';
import { escapeHtml } from '../../shared/html.ts';
import { safeAnswerCallback } from '../../shared/telegram.ts';

export interface WaitlistEntry {
  id: number;
  telegram_id: string;
  service_id: number;
  master_id: number | null;
  date_key: string;
  service_name: string;
}

export interface WaitlistService {
  subscribe(
    telegramId: string | number,
    serviceId: number,
    masterId: number | null,
    dateKey: string,
  ): Promise<boolean>;
  notifyForCancellation(
    api: Api,
    params: { serviceId: number | null; masterId: number | null; startsAt: string; timeZone: string },
    options?: { waitUntil?: WaitUntilFn },
  ): Promise<number>;
}

export function createWaitlistService(db: D1Database): WaitlistService {
  return {
    async subscribe(telegramId, serviceId, masterId, dateKey) {
      try {
        const result = await db
          .prepare(`INSERT INTO salon_waitlist(telegram_id, service_id, master_id, date_key)
            VALUES (?, ?, ?, ?)`)
          .bind(String(telegramId), serviceId, masterId, dateKey)
          .run();
        return Boolean(result.meta.changes);
      } catch (error: unknown) {
        if (String(error).toLowerCase().includes('unique')) return false;
        throw error;
      }
    },

    async notifyForCancellation(api, { serviceId, masterId, startsAt, timeZone }, { waitUntil } = {}) {
      if (!serviceId) return 0;
      const dateKey = getLocalDateKey(new Date(startsAt), timeZone);
      const { results } = await db
        .prepare(`SELECT w.id, w.telegram_id, w.service_id, w.master_id, w.date_key, s.name AS service_name
          FROM salon_waitlist w
          JOIN services s ON s.id = w.service_id
          WHERE w.status = 'waiting'
            AND w.service_id = ?
            AND w.date_key = ?
            AND (w.master_id IS NULL OR w.master_id = ?)
          ORDER BY w.created_at LIMIT 20`)
        .bind(serviceId, dateKey, masterId)
        .all<WaitlistEntry>();

      if (!results.length) return 0;

      const task = Promise.allSettled(
        results.map(async (entry) => {
          await db
            .prepare(`UPDATE salon_waitlist SET status = 'notified', notified_at = CURRENT_TIMESTAMP WHERE id = ?`)
            .bind(entry.id)
            .run();
          const label = formatCalendarDate(entry.date_key);
          const keyboard = new InlineKeyboard()
            .text('📅 Записатися', `svc:${entry.service_id}`)
            .text('💇 До послуг', 'bk:svc');
          await api.sendMessage(
            entry.telegram_id,
            `🔔 <b>Звільнилося місце!</b>\n\nНа <b>${escapeHtml(label)}</b> з’явився вільний слот для послуги «${escapeHtml(entry.service_name)}». Встигніть записатися!`,
            { parse_mode: 'HTML', reply_markup: keyboard },
          );
        }),
      ).then((outcomes) => {
        outcomes.forEach((outcome, index) => {
          if (outcome.status === 'rejected') {
            console.error(JSON.stringify({
              event: 'waitlist_notify_failed',
              waitlistId: results[index].id,
              error: String(outcome.reason),
            }));
          }
        });
      });

      if (typeof waitUntil === 'function') {
        waitUntil(task);
        return results.length;
      }
      await task;
      return results.length;
    },
  };
}

export function registerWaitlistHandlers(bot: Bot, waitlistService: WaitlistService): void {
  bot.callbackQuery(/^wl:(\d+):(\d+):(\d{4}-\d{2}-\d{2})$/, async (ctx) => {
    const serviceId = Number(ctx.match[1]);
    const masterId = Number(ctx.match[2]) || null;
    const dateKey = ctx.match[3];
    const added = await waitlistService.subscribe(ctx.from.id, serviceId, masterId, dateKey);
    await safeAnswerCallback(ctx, {
      text: added ? 'Підписку оформлено! Повідомимо, якщо звільниться час.' : 'Ви вже підписані на цю дату.',
    });
  });
}
