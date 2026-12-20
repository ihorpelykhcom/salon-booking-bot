export interface Env {
  DB?: D1Database;
  BOT_TOKEN?: string;
  WEBHOOK_SECRET?: string;
  ADMIN_IDS?: string;
  TIME_ZONE?: string;
  SALON_ADDRESS?: string;
  SALON_PHONE?: string;
  SUPPORT_URL?: string;
  MIN_LEAD_TIME_MINUTES?: string;
  MAX_DAYS_AHEAD?: string;
  CANCEL_DEADLINE_HOURS?: string;
  SLOT_STEP_MINUTES?: string;
}

export interface AppConfig {
  readonly botToken: string;
  readonly webhookSecret: string;
  readonly db: D1Database;
  readonly adminIds: ReadonlySet<string>;
  readonly timeZone: string;
  readonly salonAddress: string;
  readonly salonPhone: string;
  readonly supportUrl: string;
  readonly minLeadTimeMinutes: number;
  readonly maxDaysAhead: number;
  readonly cancelDeadlineHours: number;
  readonly slotStepMinutes: number;
}

export type WaitUntilFn = (promise: Promise<unknown>) => void;

type NumericEnvKey =
  | 'MIN_LEAD_TIME_MINUTES'
  | 'MAX_DAYS_AHEAD'
  | 'CANCEL_DEADLINE_HOURS'
  | 'SLOT_STEP_MINUTES';

const readNumber = (
  env: Env,
  key: NumericEnvKey,
  fallback: number,
  { minimum = 0 }: { minimum?: number } = {},
): number => {
  const value = Number(env[key] ?? fallback);
  if (!Number.isFinite(value) || value < minimum) {
    throw new Error(`${key} must be a number greater than or equal to ${minimum}`);
  }
  return value;
};

export function loadConfig(env: Env): AppConfig {
  if (!env.BOT_TOKEN) throw new Error('BOT_TOKEN is required');
  if (!env.WEBHOOK_SECRET) throw new Error('WEBHOOK_SECRET is required');
  if (!env.DB) throw new Error('DB binding is required');

  return Object.freeze({
    botToken: env.BOT_TOKEN,
    webhookSecret: env.WEBHOOK_SECRET,
    db: env.DB,
    adminIds: new Set((env.ADMIN_IDS ?? '').split(',').map((id) => id.trim()).filter(Boolean)),
    timeZone: env.TIME_ZONE || 'Europe/Kyiv',
    salonAddress: env.SALON_ADDRESS || 'Адресу буде додано адміністратором',
    salonPhone: env.SALON_PHONE || 'Контакт буде додано адміністратором',
    supportUrl: env.SUPPORT_URL || '',
    minLeadTimeMinutes: readNumber(env, 'MIN_LEAD_TIME_MINUTES', 120),
    maxDaysAhead: readNumber(env, 'MAX_DAYS_AHEAD', 30),
    cancelDeadlineHours: readNumber(env, 'CANCEL_DEADLINE_HOURS', 3),
    slotStepMinutes: readNumber(env, 'SLOT_STEP_MINUTES', 30, { minimum: 1 }),
  });
}
