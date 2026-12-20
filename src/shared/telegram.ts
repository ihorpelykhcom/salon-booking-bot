import type { Context } from 'grammy';
import type { InlineKeyboardMarkup, ParseMode, ReplyKeyboardMarkup, ReplyKeyboardRemove } from 'grammy/types';

interface TelegramErrorLike {
  description?: string;
  message?: string;
}

function getErrorDescription(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    const err = error as TelegramErrorLike;
    if (err.description) return err.description;
    if (err.message) return err.message;
  }
  return String(error);
}

function isMessageNotModifiedError(error: unknown): boolean {
  return getErrorDescription(error).includes('message is not modified');
}

function isMessageNotEditableError(error: unknown): boolean {
  const description = getErrorDescription(error);
  return (
    description.includes("message can't be edited")
    || description.includes('message to edit not found')
    || description.includes('there is no text in the message to edit')
  );
}

export interface SafeMessageOptions {
  parse_mode?: ParseMode;
  reply_markup?: InlineKeyboardMarkup | ReplyKeyboardMarkup | ReplyKeyboardRemove;
}

export async function safeEditOrReply(
  ctx: Context,
  text: string,
  options: SafeMessageOptions = {},
  { edit = true }: { edit?: boolean } = {},
): Promise<unknown> {
  if (edit && ctx.callbackQuery?.message) {
    try {
      const editOptions = options.reply_markup && 'inline_keyboard' in options.reply_markup
        ? { parse_mode: options.parse_mode, reply_markup: options.reply_markup }
        : { parse_mode: options.parse_mode };
      return await ctx.editMessageText(text, editOptions);
    } catch (error: unknown) {
      if (isMessageNotModifiedError(error)) {
        return ctx.callbackQuery.message;
      }
      if (!isMessageNotEditableError(error)) {
        throw error;
      }
    }
  }
  return ctx.reply(text, options);
}

export async function safeAnswerCallback(
  ctx: Context,
  options?: Parameters<Context['answerCallbackQuery']>[0],
): Promise<void> {
  if (!ctx.callbackQuery) return;
  try {
    await ctx.answerCallbackQuery(options);
  } catch {
  }
}
