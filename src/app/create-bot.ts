import { Bot } from 'grammy';
import type { AppConfig, WaitUntilFn } from '../config/env.ts';
import { createAdminCatalogRepository } from '../features/admin/catalog-repository.ts';
import { registerAdminHandlers } from '../features/admin/handlers.ts';
import { createAdminRepository } from '../features/admin/repository.ts';
import { createAdminService } from '../features/admin/service.ts';
import { registerAppointmentHandlers } from '../features/appointments/handlers.ts';
import { createAppointmentRepository } from '../features/appointments/repository.ts';
import { createAppointmentService } from '../features/appointments/service.ts';
import { registerBookingHandlers } from '../features/booking/handlers.ts';
import { createBookingRepository } from '../features/booking/repository.ts';
import { createBookingService } from '../features/booking/service.ts';
import { registerMenuHandlers } from '../features/menu/handlers.ts';
import { mainMenuKeyboard } from '../features/menu/keyboards.ts';
import { createReviewRepository, registerReviewHandlers } from '../features/reviews/service.ts';
import { createWaitlistService } from '../features/waitlist/service.ts';
import { safeAnswerCallback } from '../shared/telegram.ts';

export interface CreateBotOptions {
  botInfo?: Bot['botInfo'] | null;
  waitUntil?: WaitUntilFn;
}

export function createBot(config: AppConfig, { botInfo, waitUntil }: CreateBotOptions = {}): Bot {
  const bot = new Bot(config.botToken, botInfo ? { botInfo } : undefined);

  bot.use(async (ctx, next) => {
    if (ctx.chat && ctx.chat.type !== 'private') return;
    await next();
  });

  const bookingRepository = createBookingRepository(config.db);
  const appointmentRepository = createAppointmentRepository(config.db);
  const adminRepository = createAdminRepository(config.db);
  const adminCatalogRepository = createAdminCatalogRepository(config.db);
  const reviewRepository = createReviewRepository(config.db);
  const waitlistService = createWaitlistService(config.db);
  const bookingService = createBookingService(bookingRepository, config);
  const appointmentService = createAppointmentService(appointmentRepository, config);
  const adminService = createAdminService(adminRepository, adminCatalogRepository);

  registerMenuHandlers(bot, config);
  const { showDateSelection } = registerBookingHandlers(bot, {
    bookingService,
    waitlistService,
    config,
    waitUntil,
  });
  registerAppointmentHandlers(bot, {
    appointmentService,
    bookingService,
    waitlistService,
    showDateSelection,
    config,
    waitUntil,
  });
  registerReviewHandlers(bot, reviewRepository);
  registerAdminHandlers(bot, { adminService, waitlistService, config, waitUntil });

  bot.on('message:text', async (ctx) => {
    await ctx.reply('Будь ласка, скористайтесь кнопками меню.', {
      reply_markup: mainMenuKeyboard(),
    });
  });

  bot.catch(async (error) => {
    console.error(JSON.stringify({
      event: 'telegram_update_failed',
      updateId: error.ctx?.update?.update_id,
      error: String(error.error),
    }));
    const ctx = error.ctx;
    if (!ctx) return;
    await safeAnswerCallback(ctx, { text: 'Сталася помилка. Спробуйте ще раз.' });
    try {
      await ctx.reply('Вибачте, сталася тимчасова помилка. Спробуйте ще раз або натисніть /start.', {
        reply_markup: mainMenuKeyboard(),
      });
    } catch {
    }
  });

  return bot;
}
