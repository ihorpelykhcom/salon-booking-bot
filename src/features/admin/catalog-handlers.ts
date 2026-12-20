import type { Bot, Context } from 'grammy';
import type { AppConfig } from '../../config/env.ts';
import { safeAnswerCallback } from '../../shared/telegram.ts';
import { createAdminCatalogViews } from './catalog-views.ts';
import type { AdminService } from './types.ts';

export function registerAdminCatalogHandlers(
  bot: Bot,
  { adminService, config }: { adminService: AdminService; config: Pick<AppConfig, 'timeZone' | 'adminIds'> },
): void {
  const isAdmin = (ctx: Context): boolean => config.adminIds.has(String(ctx.from?.id));
  const views = createAdminCatalogViews(adminService, config);

  bot.callbackQuery('salon_admin:services', async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    await safeAnswerCallback(ctx);
    await views.renderServices(ctx, { edit: true });
  });

  bot.callbackQuery(/^salon_admin:svc:(\d+)$/, async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    await safeAnswerCallback(ctx);
    await views.renderServiceEdit(ctx, Number(ctx.match[1]), { edit: true });
  });

  bot.callbackQuery(/^salon_admin:toggle_svc:(\d+)$/, async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    const serviceId = Number(ctx.match[1]);
    await adminService.toggleServiceActive(serviceId);
    await safeAnswerCallback(ctx, { text: 'Статус послуги оновлено.' });
    await views.renderServiceEdit(ctx, serviceId, { edit: true });
  });

  bot.callbackQuery(/^salon_admin:svc_p:(\d+):(-?\d+)$/, async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    const serviceId = Number(ctx.match[1]);
    await adminService.adjustServicePrice(serviceId, Number(ctx.match[2]));
    await safeAnswerCallback(ctx, { text: 'Ціну оновлено.' });
    await views.renderServiceEdit(ctx, serviceId, { edit: true });
  });

  bot.callbackQuery(/^salon_admin:svc_d:(\d+):(-?\d+)$/, async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    const serviceId = Number(ctx.match[1]);
    await adminService.adjustServiceDuration(serviceId, Number(ctx.match[2]));
    await safeAnswerCallback(ctx, { text: 'Тривалість оновлено.' });
    await views.renderServiceEdit(ctx, serviceId, { edit: true });
  });

  bot.callbackQuery('salon_admin:masters', async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    await safeAnswerCallback(ctx);
    await views.renderMasters(ctx, { edit: true });
  });

  bot.callbackQuery(/^salon_admin:toggle_mst:(\d+)$/, async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    await adminService.toggleMasterActive(Number(ctx.match[1]));
    await safeAnswerCallback(ctx, { text: 'Статус майстра оновлено.' });
    await views.renderMasters(ctx, { edit: true });
  });

  bot.callbackQuery(/^salon_admin:days_off:(\d+)$/, async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    await safeAnswerCallback(ctx);
    await views.renderMasterDaysOff(ctx, Number(ctx.match[1]), { edit: true });
  });

  bot.callbackQuery(/^salon_admin:dayoff:(\d+):(\d{4}-\d{2}-\d{2})$/, async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    const masterId = Number(ctx.match[1]);
    const added = await adminService.toggleMasterDayOff(masterId, ctx.match[2]);
    await safeAnswerCallback(ctx, { text: added ? 'Вихідний додано.' : 'Вихідний знято.' });
    await views.renderMasterDaysOff(ctx, masterId, { edit: true });
  });
}
