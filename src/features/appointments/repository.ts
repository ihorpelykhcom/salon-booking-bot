import type {
  ActiveClientAppointment,
  AppointmentRepository,
  TelegramId,
  UpcomingClientAppointment,
} from './types.ts';

export function createAppointmentRepository(db: D1Database): AppointmentRepository {
  return {
    async listUpcomingForClient(telegramId: TelegramId, now: Date = new Date()) {
      const { results } = await db
        .prepare(`SELECT id, service_name, service_price, master_name, starts_at, status, confirmed_by_client_at
          FROM appointments
          WHERE telegram_id = ? AND status IN ('pending','confirmed') AND starts_at > ?
          ORDER BY starts_at`)
        .bind(String(telegramId), now.toISOString())
        .all<UpcomingClientAppointment>();
      return results;
    },

    async findActiveForClient(appointmentId: number, telegramId: TelegramId) {
      return db
        .prepare(`SELECT id, service_id, master_id, service_name, master_name, starts_at, ends_at, client_name, client_phone
          FROM appointments
          WHERE id = ? AND telegram_id = ? AND status IN ('pending','confirmed')`)
        .bind(appointmentId, String(telegramId))
        .first<ActiveClientAppointment>();
    },

    async cancel(appointmentId: number, telegramId: TelegramId) {
      const result = await db
        .prepare(`UPDATE appointments SET status = 'cancelled'
          WHERE id = ? AND telegram_id = ? AND status IN ('pending','confirmed')`)
        .bind(appointmentId, String(telegramId))
        .run();
      return Boolean(result.meta.changes);
    },

    async confirmAttendance(appointmentId: number, telegramId: TelegramId) {
      const result = await db
        .prepare(`UPDATE appointments SET confirmed_by_client_at = CURRENT_TIMESTAMP
          WHERE id = ? AND telegram_id = ? AND status IN ('pending','confirmed')`)
        .bind(appointmentId, String(telegramId))
        .run();
      return Boolean(result.meta.changes);
    },
  };
}
