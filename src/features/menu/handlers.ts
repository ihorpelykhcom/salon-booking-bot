import type { Bot } from 'grammy';
import type { AppConfig } from '../../config/env.ts';
import { mainMenuKeyboard } from './keyboards.ts';
import { escapeHtml } from '../../shared/html.ts';
import { MENU_LABELS } from '../../shared/menu-labels.ts';

export function registerMenuHandlers(bot: Bot, config: AppConfig): void {
  bot.command('start', async (ctx) => {
    await ctx.reply('Вітаємо! Оберіть дію 👇', { reply_markup: mainMenuKeyboard() });
  });

  bot.hears(MENU_LABELS.CONTACTS, async (ctx) => {
    const lines = [
      `📍 ${escapeHtml(config.salonAddress)}`,
      `☎️ ${escapeHtml(config.salonPhone)}`,
    ];
    if (config.supportUrl) {
      lines.push(`💬 <a href="${escapeHtml(config.supportUrl)}">Написати в підтримку</a>`);
    }
    await ctx.reply(lines.join('\n'), {
      parse_mode: 'HTML',
      reply_markup: mainMenuKeyboard(),
    });
  });
}
