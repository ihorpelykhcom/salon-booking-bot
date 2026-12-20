import { InlineKeyboard } from 'grammy';
import type { Api } from 'grammy';
import type { AppConfig } from '../../config/env.ts';
import { formatDateTime, getDateKeyOffset, getLocalDateKey } from '../../shared/date-time.ts';
import { escapeHtml } from '../../shared/html.ts';

interface DueReminderRow {
  id: number;
  telegram_id: string;
  service_name: string;
  master_name: string;
  starts_at: string;
  confirmed_by_client_at: string | null;
}

export type ReminderColumn = 'reminder_24h_sent_at' | 'reminder_2h_sent_at';

export function getReminderHeading(
  column: ReminderColumn,
  startsAtIso: string,
  timeZone: string,
  now: Date = new Date(),
): string {
  if (column === 'reminder_2h_sent_at') {
    return 'Скоро ваш візит';
  }
  const apptDate = getLocalDateKey(new Date(startsAtIso), timeZone);
  const today = getDateKeyOffset(0, timeZone, now);
  const tomorrow = getDateKeyOffset(1, timeZone, now);
  if (apptDate === today) return 'Нагадування про запис сьогодні';
  if (apptDate === tomorrow) return 'Нагадування про запис завтра';
  return 'Нагадування про ваш запис';
}

function isPermanentDeliveryError(error: unknown): boolean {
  if (typeof error === 'object' && error !== null && 'error_code' in error) {
    const code = (error as { error_code?: unknown }).error_code;
    if (code === 403 || code === 400) return true;
  }
  const message = String(error).toLowerCase();
  return (
    message.includes('bot was blocked')
    || message.includes('user is deactivated')
    || message.includes('chat not found')
  );
}

export async function sendDueReminders(
  db: D1Database,
  api: Api,
  config: Pick<AppConfig, 'timeZone' | 'salonAddress'>,
  now: Date = new Date(),
): Promise<{ sentCount: number }> {
  const nowIso = now.toISOString();
  const in2hIso = new Date(now.getTime() + 2 * 60 * 60_000).toISOString();
  const in24hIso = new Date(now.getTime() + 24 * 60 * 60_000).toISOString();

  const [due24hRes, due2hRes] = await db.batch<DueReminderRow>([
    db.prepare(`SELECT id, telegram_id, service_name, master_name, starts_at, confirmed_by_client_at
      FROM appointments
      WHERE status IN ('pending','confirmed')
        AND reminder_24h_sent_at IS NULL
        AND starts_at > ? AND starts_at <= ?
      ORDER BY starts_at LIMIT 50`).bind(in2hIso, in24hIso),
    db.prepare(`SELECT id, telegram_id, service_name, master_name, starts_at, confirmed_by_client_at
      FROM appointments
      WHERE status IN ('pending','confirmed')
        AND reminder_2h_sent_at IS NULL
        AND starts_at > ? AND starts_at <= ?
      ORDER BY starts_at LIMIT 50`).bind(nowIso, in2hIso),
  ]);

  let sentCount = 0;

  async function processReminder(candidate: DueReminderRow, column: ReminderColumn): Promise<void> {
    const claimed = await db
      .prepare(`UPDATE appointments
        SET ${column} = ?
        WHERE id = ? AND ${column} IS NULL AND status IN ('pending','confirmed')
        RETURNING id, telegram_id, service_name, master_name, starts_at, confirmed_by_client_at`)
      .bind(nowIso, candidate.id)
      .first<DueReminderRow>();

    if (!claimed) return;

    const heading = getReminderHeading(column, claimed.starts_at, config.timeZone, now);
    const when = formatDateTime(claimed.starts_at, config.timeZone);
    const text = [
      `⏰ <b>${heading}</b>`,
      '',
      `💇 ${escapeHtml(claimed.service_name)}`,
      `👩‍🎨 Майстер: ${escapeHtml(claimed.master_name)}`,
      `📅 ${escapeHtml(when)}`,
      `📍 ${escapeHtml(config.salonAddress)}`,
    ].join('\n');

    const keyboard = new InlineKeyboard();
    if (!claimed.confirmed_by_client_at) {
      keyboard.text('✅ Підтверджую візит', `confirm_visit:${claimed.id}`);
    }
    keyboard.text('❌ Скасувати', `cancel_ask:${claimed.id}`);

    try {
      await api.sendMessage(claimed.telegram_id, text, {
        parse_mode: 'HTML',
        reply_markup: keyboard,
      });
      sentCount += 1;
    } catch (error: unknown) {
      const permanent = isPermanentDeliveryError(error);
      if (!permanent) {
        await db
          .prepare(`UPDATE appointments SET ${column} = NULL WHERE id = ? AND ${column} = ?`)
          .bind(claimed.id, nowIso)
          .run();
      }
      console.error(JSON.stringify({
        event: 'reminder_send_failed',
        appointmentId: claimed.id,
        reminderType: column,
        permanent,
        error: String(error),
      }));
    }
  }

  for (const appointment of due24hRes.results) {
    await processReminder(appointment, 'reminder_24h_sent_at');
  }
  for (const appointment of due2hRes.results) {
    await processReminder(appointment, 'reminder_2h_sent_at');
  }

  return { sentCount };
}
