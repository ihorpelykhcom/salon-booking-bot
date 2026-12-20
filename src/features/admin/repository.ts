import type {
  AdminAnalytics,
  AdminAppointmentDetail,
  AdminAppointmentListItem,
  AdminAppointmentSummary,
  AdminRepository,
  AppointmentFilter,
  AppointmentStatus,
  UpdatableAppointmentStatus,
} from './types.ts';

interface CountRow {
  count: number;
}

interface AnalyticsRow {
  done_count: number;
  cancelled_count: number;
  no_show_count: number;
  upcoming_count: number;
  revenue: number;
}

function buildFilterWhere(filter: AppointmentFilter, nowIso: string): { clause: string; params: unknown[] } {
  switch (filter) {
    case 'upcoming':
      return {
        clause: "WHERE starts_at >= ? AND status IN ('pending','confirmed')",
        params: [nowIso],
      };
    case 'cancelled':
      return { clause: "WHERE status = 'cancelled'", params: [] };
    case 'done':
      return { clause: "WHERE status = 'done'", params: [] };
    case 'all':
    default:
      return { clause: '', params: [] };
  }
}

export function createAdminRepository(db: D1Database): AdminRepository {
  return {
    async getOverview(now: Date = new Date()) {
      const nowIso = now.toISOString();
      const [servicesCount, mastersCount, appointmentsCount, recentRes] = await db.batch([
        db.prepare('SELECT COUNT(*) AS count FROM services WHERE active = 1'),
        db.prepare('SELECT COUNT(*) AS count FROM masters WHERE active = 1'),
        db.prepare("SELECT COUNT(*) AS count FROM appointments WHERE starts_at >= ? AND status IN ('pending','confirmed')")
          .bind(nowIso),
        db.prepare(`SELECT id, client_name, client_phone, service_name, master_name, starts_at, status
          FROM appointments WHERE starts_at >= ? AND status IN ('pending','confirmed') ORDER BY starts_at LIMIT 5`)
          .bind(nowIso),
      ]);

      return {
        activeServices: (servicesCount.results[0] as CountRow | undefined)?.count ?? 0,
        activeMasters: (mastersCount.results[0] as CountRow | undefined)?.count ?? 0,
        upcomingAppointments: (appointmentsCount.results[0] as CountRow | undefined)?.count ?? 0,
        recentAppointments: recentRes.results as unknown as AdminAppointmentSummary[],
      };
    },

    async getAnalytics(): Promise<AdminAnalytics> {
      const row = await db
        .prepare(`SELECT
            SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS done_count,
            SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_count,
            SUM(CASE WHEN status = 'no_show' THEN 1 ELSE 0 END) AS no_show_count,
            SUM(CASE WHEN status IN ('pending','confirmed') THEN 1 ELSE 0 END) AS upcoming_count,
            COALESCE(SUM(CASE WHEN status = 'done' THEN service_price ELSE 0 END), 0) AS revenue
          FROM appointments`)
        .first<AnalyticsRow>();
      return {
        doneCount: row?.done_count ?? 0,
        cancelledCount: row?.cancelled_count ?? 0,
        noShowCount: row?.no_show_count ?? 0,
        upcomingCount: row?.upcoming_count ?? 0,
        revenue: row?.revenue ?? 0,
      };
    },

    async listAppointmentsPage(filter, page = 0, pageSize = 8, now: Date = new Date()) {
      const { clause, params } = buildFilterWhere(filter, now.toISOString());
      const orderDir = filter === 'upcoming' ? 'ASC' : 'DESC';

      const countRow = await db
        .prepare(`SELECT COUNT(*) AS count FROM appointments ${clause}`)
        .bind(...params)
        .first<CountRow>();
      const total = countRow?.count ?? 0;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      const safePage = Math.max(0, Math.min(Math.floor(page) || 0, totalPages - 1));
      const offset = safePage * pageSize;

      const { results } = await db
        .prepare(`SELECT id, telegram_id, client_name, client_phone, service_name, master_name,
            starts_at, status, confirmed_by_client_at
          FROM appointments ${clause} ORDER BY starts_at ${orderDir} LIMIT ? OFFSET ?`)
        .bind(...params, pageSize, offset)
        .all<AdminAppointmentListItem>();

      return { total, page: safePage, totalPages, items: results };
    },

    async findAppointmentById(id: number) {
      return db
        .prepare(`SELECT a.id, a.telegram_id, a.service_id, a.master_id, a.client_name, a.client_phone,
            a.service_name, a.service_price, a.master_name, a.starts_at, a.status,
            a.confirmed_by_client_at, c.notes AS client_notes
          FROM appointments a
          LEFT JOIN clients c ON c.telegram_id = a.telegram_id
          WHERE a.id = ?`)
        .bind(id)
        .first<AdminAppointmentDetail>();
    },

    async updateAppointmentStatus(
      id: number,
      status: UpdatableAppointmentStatus,
      allowedFrom: readonly AppointmentStatus[],
    ) {
      if (!allowedFrom.length) return false;
      const placeholders = allowedFrom.map(() => '?').join(', ');
      const result = await db
        .prepare(`UPDATE appointments SET status = ? WHERE id = ? AND status IN (${placeholders})`)
        .bind(status, id, ...allowedFrom)
        .run();
      return Boolean(result.meta.changes);
    },

    async updateClientNotes(telegramId: string, notes: string) {
      await db
        .prepare(`INSERT INTO clients(telegram_id, notes) VALUES (?, ?)
          ON CONFLICT(telegram_id) DO UPDATE SET notes = excluded.notes`)
        .bind(telegramId, notes.trim().slice(0, 500) || null)
        .run();
    },
  };
}
