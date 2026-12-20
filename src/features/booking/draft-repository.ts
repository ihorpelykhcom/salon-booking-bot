import type {
  BookingDraft,
  BookingDraftRepository,
  ClientProfile,
  RescheduleAppointment,
} from './types.ts';

export function createBookingDraftRepository(db: D1Database): BookingDraftRepository {
  return {
    async saveDraft(telegramId, values) {
      const current = await this.getDraft(telegramId);
      const draft: BookingDraft = {
        telegram_id: String(telegramId),
        service_id: values.serviceId !== undefined ? values.serviceId : current?.service_id ?? null,
        master_id: values.masterId !== undefined ? values.masterId : current?.master_id ?? null,
        any_master: values.anyMaster !== undefined ? (values.anyMaster ? 1 : 0) : current?.any_master ?? 0,
        starts_at: values.startsAt !== undefined ? values.startsAt : current?.starts_at ?? null,
        client_name: values.name !== undefined ? values.name : current?.client_name ?? null,
        phone: values.phone !== undefined ? values.phone : current?.phone ?? null,
        step: values.step !== undefined ? values.step : current?.step ?? null,
        reschedule_appointment_id: values.rescheduleAppointmentId !== undefined
          ? values.rescheduleAppointmentId
          : current?.reschedule_appointment_id ?? null,
      };
      await db
        .prepare(`INSERT INTO booking_drafts(
            telegram_id, service_id, master_id, any_master, starts_at,
            client_name, phone, step, reschedule_appointment_id, updated_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, unixepoch())
          ON CONFLICT(telegram_id) DO UPDATE SET
            service_id = excluded.service_id,
            master_id = excluded.master_id,
            any_master = excluded.any_master,
            starts_at = excluded.starts_at,
            client_name = excluded.client_name,
            phone = excluded.phone,
            step = excluded.step,
            reschedule_appointment_id = excluded.reschedule_appointment_id,
            updated_at = unixepoch()`)
        .bind(
          draft.telegram_id,
          draft.service_id,
          draft.master_id,
          draft.any_master,
          draft.starts_at,
          draft.client_name,
          draft.phone,
          draft.step,
          draft.reschedule_appointment_id,
        )
        .run();
      return draft;
    },

    async getDraft(telegramId) {
      return db
        .prepare('SELECT * FROM booking_drafts WHERE telegram_id = ? AND updated_at > unixepoch() - 1800')
        .bind(String(telegramId))
        .first<BookingDraft>();
    },

    async clearDraft(telegramId) {
      await db.prepare('DELETE FROM booking_drafts WHERE telegram_id = ?').bind(String(telegramId)).run();
    },

    async findClient(telegramId) {
      return db
        .prepare('SELECT name, phone FROM clients WHERE telegram_id = ?')
        .bind(String(telegramId))
        .first<ClientProfile>();
    },

    async hasClientOverlap(telegramId, startsAt, endsAt, { excludeAppointmentId = null } = {}) {
      const sql = excludeAppointmentId
        ? `SELECT 1 FROM appointments
           WHERE telegram_id = ? AND status IN ('pending','confirmed')
             AND starts_at < ? AND ends_at > ? AND id != ? LIMIT 1`
        : `SELECT 1 FROM appointments
           WHERE telegram_id = ? AND status IN ('pending','confirmed')
             AND starts_at < ? AND ends_at > ? LIMIT 1`;
      const params: unknown[] = excludeAppointmentId
        ? [String(telegramId), endsAt, startsAt, excludeAppointmentId]
        : [String(telegramId), endsAt, startsAt];
      const row = await db.prepare(sql).bind(...params).first();
      return Boolean(row);
    },

    async createAppointmentIfAvailable(draft, service, master) {
      if (!draft.starts_at) return null;
      const endsAt = new Date(new Date(draft.starts_at).getTime() + service.duration_min * 60_000).toISOString();
      const result = await db
        .prepare(`INSERT INTO appointments(
            telegram_id, master_id, service_id, service_name, service_price,
            master_name, starts_at, ends_at, status, client_name, client_phone
          )
          SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?
          WHERE NOT EXISTS (
            SELECT 1 FROM appointments
            WHERE master_id = ? AND status IN ('pending','confirmed') AND starts_at < ? AND ends_at > ?
          )
          AND NOT EXISTS (
            SELECT 1 FROM appointments
            WHERE telegram_id = ? AND status IN ('pending','confirmed') AND starts_at < ? AND ends_at > ?
          )`)
        .bind(
          draft.telegram_id,
          master.id,
          service.id,
          service.name,
          service.price,
          master.name,
          draft.starts_at,
          endsAt,
          draft.client_name,
          draft.phone,
          master.id,
          endsAt,
          draft.starts_at,
          draft.telegram_id,
          endsAt,
          draft.starts_at,
        )
        .run();
      return result.meta.changes ? result.meta.last_row_id : null;
    },

    async finalizeBooking(telegramId, name, phone) {
      await db.batch([
        db.prepare(`INSERT INTO clients(telegram_id, name, phone) VALUES (?, ?, ?)
          ON CONFLICT(telegram_id) DO UPDATE SET name = excluded.name, phone = excluded.phone`)
          .bind(String(telegramId), name, phone),
        db.prepare('DELETE FROM booking_drafts WHERE telegram_id = ?').bind(String(telegramId)),
      ]);
    },

    async findAppointmentForReschedule(appointmentId, telegramId) {
      return db
        .prepare(`SELECT id, telegram_id, master_id, service_id, service_name, service_price,
            master_name, starts_at, ends_at, client_name, client_phone
          FROM appointments
          WHERE id = ? AND telegram_id = ? AND status IN ('pending','confirmed')`)
        .bind(appointmentId, String(telegramId))
        .first<RescheduleAppointment>();
    },

    async rescheduleAppointmentIfAvailable(appointmentId, telegramId, master, startsAt, endsAt) {
      const result = await db
        .prepare(`UPDATE appointments
          SET master_id = ?, master_name = ?, starts_at = ?, ends_at = ?,
              confirmed_by_client_at = NULL, reminder_24h_sent_at = NULL, reminder_2h_sent_at = NULL
          WHERE id = ? AND telegram_id = ? AND status IN ('pending','confirmed')
            AND NOT EXISTS (
              SELECT 1 FROM appointments
              WHERE master_id = ? AND id != ? AND status IN ('pending','confirmed')
                AND starts_at < ? AND ends_at > ?
            )
            AND NOT EXISTS (
              SELECT 1 FROM appointments
              WHERE telegram_id = ? AND id != ? AND status IN ('pending','confirmed')
                AND starts_at < ? AND ends_at > ?
            )`)
        .bind(
          master.id,
          master.name,
          startsAt,
          endsAt,
          appointmentId,
          String(telegramId),
          master.id,
          appointmentId,
          endsAt,
          startsAt,
          String(telegramId),
          appointmentId,
          endsAt,
          startsAt,
        )
        .run();
      return Boolean(result.meta.changes);
    },
  };
}
