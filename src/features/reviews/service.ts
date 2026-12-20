import type { Api, Bot } from 'grammy';
import { InlineKeyboard } from 'grammy';
import { escapeHtml } from '../../shared/html.ts';
import { safeAnswerCallback, safeEditOrReply } from '../../shared/telegram.ts';

export interface ReviewRepository {
  saveRating(appointmentId: number, telegramId: string | number, rating: number): Promise<'saved' | 'exists' | 'not_found'>;
}

export function createReviewRepository(db: D1Database): ReviewRepository {
  return {
    async saveRating(appointmentId, telegramId, rating) {
      const appt = await db
        .prepare(`SELECT id, master_id, service_id FROM appointments
          WHERE id = ? AND telegram_id = ? AND status = 'done'`)
        .bind(appointmentId, String(telegramId))
        .first<{ id: number; master_id: number; service_id: number | null }>();
      if (!appt) return 'not_found';

      try {
        await db
          .prepare(`INSERT INTO salon_reviews(appointment_id, telegram_id, master_id, service_id, rating)
            VALUES (?, ?, ?, ?, ?)`)
          .bind(appt.id, String(telegramId), appt.master_id, appt.service_id, rating)
          .run();
        return 'saved';
      } catch (error: unknown) {
        if (String(error).toLowerCase().includes('unique')) return 'exists';
        throw error;
      }
    },
  };
}

export async function sendReviewPrompt(
  api: Api,
  telegramId: string,
  appointmentId: number,
  serviceName: string,
  masterName: string,
): Promise<void> {
  const keyboard = new InlineKeyboard();
  for (let stars = 1; stars <= 5; stars += 1) {
    keyboard.text(`${stars}⭐`, `rate:${appointmentId}:${stars}`);
  }
  try {
    await api.sendMessage(
      telegramId,
      `Дякуємо, що завітали до нас! 💜\nОцініть, будь ласка, візит <b>${escapeHtml(serviceName)}</b> (майстер: ${escapeHtml(masterName)}):`,
      { parse_mode: 'HTML', reply_markup: keyboard },
    );
  } catch (error: unknown) {
    console.error(JSON.stringify({
      event: 'review_prompt_failed',
      appointmentId,
      error: String(error),
    }));
  }
}

export function registerReviewHandlers(bot: Bot, reviewRepository: ReviewRepository): void {
  bot.callbackQuery(/^rate:(\d+):([1-5])$/, async (ctx) => {
    const appointmentId = Number(ctx.match[1]);
    const rating = Number(ctx.match[2]);
    const result = await reviewRepository.saveRating(appointmentId, ctx.from.id, rating);

    if (result === 'not_found') {
      await safeAnswerCallback(ctx, { text: 'Запис не знайдено.' });
      return;
    }
    if (result === 'exists') {
      await safeAnswerCallback(ctx, { text: 'Ви вже залишили оцінку для цього візиту.' });
      return;
    }
    await safeAnswerCallback(ctx, { text: `Дякуємо за оцінку ${rating}⭐!` });
    await safeEditOrReply(ctx, `Дякуємо за вашу оцінку: <b>${'⭐'.repeat(rating)}</b> 💜`, {
      parse_mode: 'HTML',
    });
  });
}
