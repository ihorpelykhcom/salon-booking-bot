import { getUtcRangeEnvelope } from '../../shared/date-time.ts';
import type {
  AvailableMaster,
  BookedInterval,
  BookingScheduleRepository,
  MasterItem,
  ServiceItem,
  TimeWindow,
} from './types.ts';

interface WorkHourRow {
  master_id: number;
  weekday: number;
  start_min: number;
  end_min: number;
}

interface DayOffRow {
  master_id: number;
  date: string;
}

interface AppointmentSlotRow {
  master_id: number;
  starts_at: string;
  ends_at: string;
}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ');
}

export function createBookingScheduleRepository(db: D1Database): BookingScheduleRepository {
  return {
    async listActiveServices() {
      const { results } = await db
        .prepare('SELECT id, name, duration_min, price FROM services WHERE active = 1 ORDER BY name')
        .all<ServiceItem>();
      return results;
    },

    async findActiveService(id) {
      return db
        .prepare('SELECT id, name, duration_min, price FROM services WHERE id = ? AND active = 1')
        .bind(id)
        .first<ServiceItem>();
    },

    async listMastersForService(serviceId) {
      const { results } = await db
        .prepare(`SELECT m.id, m.name,
            ROUND(AVG(r.rating), 1) AS avg_rating,
            COUNT(r.id) AS review_count
          FROM masters m
          JOIN master_services ms ON ms.master_id = m.id
          LEFT JOIN salon_reviews r ON r.master_id = m.id
          WHERE ms.service_id = ? AND m.active = 1
          GROUP BY m.id, m.name
          ORDER BY m.name`)
        .bind(serviceId)
        .all<MasterItem>();
      return results;
    },

    async listAvailableMasters(serviceId, masterId) {
      const { results } = await db
        .prepare(`SELECT m.id, m.name, s.duration_min FROM masters m
          JOIN master_services ms ON ms.master_id = m.id
          JOIN services s ON s.id = ms.service_id
          WHERE s.id = ? AND s.active = 1 AND m.active = 1 AND (? IS NULL OR m.id = ?)
          ORDER BY m.name`)
        .bind(serviceId, masterId, masterId)
        .all<AvailableMaster>();
      return results;
    },

    async findMaster(id) {
      return db
        .prepare('SELECT id, name FROM masters WHERE id = ? AND active = 1')
        .bind(id)
        .first<MasterItem>();
    },

    async getScheduleData(masterIds, firstDateKey, lastDateKey, { excludeAppointmentId = null } = {}) {
      if (!masterIds.length) {
        return {
          workHoursByMaster: new Map(),
          breaksByMaster: new Map(),
          daysOffByMaster: new Map(),
          appointmentsByMaster: new Map(),
        };
      }

      const inClause = placeholders(masterIds.length);
      const { startUtc, endUtc } = getUtcRangeEnvelope(firstDateKey, lastDateKey);

      const appointmentsSql = excludeAppointmentId
        ? `SELECT master_id, starts_at, ends_at FROM appointments
           WHERE master_id IN (${inClause}) AND status IN ('pending','confirmed')
             AND starts_at < ? AND ends_at > ? AND id != ?`
        : `SELECT master_id, starts_at, ends_at FROM appointments
           WHERE master_id IN (${inClause}) AND status IN ('pending','confirmed')
             AND starts_at < ? AND ends_at > ?`;

      const appointmentsParams: unknown[] = excludeAppointmentId
        ? [...masterIds, endUtc, startUtc, excludeAppointmentId]
        : [...masterIds, endUtc, startUtc];

      const [hoursRes, breaksRes, daysOffRes, appointmentsRes] = await db.batch([
        db.prepare(`SELECT master_id, weekday, start_min, end_min FROM work_hours WHERE master_id IN (${inClause})`)
          .bind(...masterIds),
        db.prepare(`SELECT master_id, weekday, start_min, end_min FROM breaks WHERE master_id IN (${inClause})`)
          .bind(...masterIds),
        db.prepare(`SELECT master_id, date FROM days_off WHERE master_id IN (${inClause}) AND date BETWEEN ? AND ?`)
          .bind(...masterIds, firstDateKey, lastDateKey),
        db.prepare(appointmentsSql).bind(...appointmentsParams),
      ]);

      const workHoursByMaster = new Map<number, Map<number, TimeWindow>>();
      for (const row of hoursRes.results as unknown as WorkHourRow[]) {
        let byWeekday = workHoursByMaster.get(row.master_id);
        if (!byWeekday) {
          byWeekday = new Map();
          workHoursByMaster.set(row.master_id, byWeekday);
        }
        byWeekday.set(row.weekday, { start_min: row.start_min, end_min: row.end_min });
      }

      const breaksByMaster = new Map<number, Map<number, TimeWindow[]>>();
      for (const row of breaksRes.results as unknown as WorkHourRow[]) {
        let byWeekday = breaksByMaster.get(row.master_id);
        if (!byWeekday) {
          byWeekday = new Map();
          breaksByMaster.set(row.master_id, byWeekday);
        }
        const list = byWeekday.get(row.weekday) ?? [];
        list.push({ start_min: row.start_min, end_min: row.end_min });
        byWeekday.set(row.weekday, list);
      }

      const daysOffByMaster = new Map<number, Set<string>>();
      for (const row of daysOffRes.results as unknown as DayOffRow[]) {
        let dates = daysOffByMaster.get(row.master_id);
        if (!dates) {
          dates = new Set();
          daysOffByMaster.set(row.master_id, dates);
        }
        dates.add(row.date);
      }

      const appointmentsByMaster = new Map<number, BookedInterval[]>();
      for (const row of appointmentsRes.results as unknown as AppointmentSlotRow[]) {
        const list = appointmentsByMaster.get(row.master_id) ?? [];
        list.push({ starts_at: row.starts_at, ends_at: row.ends_at });
        appointmentsByMaster.set(row.master_id, list);
      }

      return { workHoursByMaster, breaksByMaster, daysOffByMaster, appointmentsByMaster };
    },
  };
}
