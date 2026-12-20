import type { Bot, Context } from 'grammy';
import type { AppConfig, WaitUntilFn } from '../../config/env.ts';
import { registerConfirmationHandlers } from './confirmation-handlers.ts';
import { registerSelectionHandlers } from './selection-handlers.ts';
import type { BookingDraft, BookingService } from './types.ts';
import type { WaitlistService } from '../waitlist/service.ts';
import { registerWaitlistHandlers } from '../waitlist/service.ts';
import { createBookingViews } from './views.ts';

export interface RegisterBookingHandlersDeps {
  bookingService: BookingService;
  waitlistService?: WaitlistService;
  config: AppConfig;
  waitUntil?: WaitUntilFn;
}

export interface BookingHandlerExports {
  showDateSelection: (ctx: Context, draft: BookingDraft, options?: { edit?: boolean }) => Promise<void>;
}

export function registerBookingHandlers(
  bot: Bot,
  { bookingService, waitlistService, config, waitUntil }: RegisterBookingHandlersDeps,
): BookingHandlerExports {
  const views = createBookingViews(bookingService, config);
  registerSelectionHandlers(bot, bookingService, views);
  if (waitlistService) registerWaitlistHandlers(bot, waitlistService);
  registerConfirmationHandlers(bot, { bookingService, views, config, waitUntil });
  return { showDateSelection: views.showDateSelection };
}
