import type { AdminCatalogRepository, AdminMasterItem, AdminServiceItem } from './types.ts';

export function createAdminCatalogRepository(db: D1Database): AdminCatalogRepository {
  return {
    async listServices() {
      const { results } = await db
        .prepare('SELECT id, name, duration_min, price, active FROM services ORDER BY active DESC, name')
        .all<AdminServiceItem>();
      return results;
    },

    async findService(serviceId: number) {
      return db
        .prepare('SELECT id, name, duration_min, price, active FROM services WHERE id = ?')
        .bind(serviceId)
        .first<AdminServiceItem>();
    },

    async toggleServiceActive(serviceId: number) {
      await db
        .prepare('UPDATE services SET active = CASE WHEN active = 1 THEN 0 ELSE 1 END WHERE id = ?')
        .bind(serviceId)
        .run();
    },

    async adjustServicePrice(serviceId: number, delta: number) {
      return db
        .prepare(`UPDATE services SET price = MAX(0, price + ?) WHERE id = ?
          RETURNING id, name, duration_min, price, active`)
        .bind(delta, serviceId)
        .first<AdminServiceItem>();
    },

    async adjustServiceDuration(serviceId: number, delta: number) {
      return db
        .prepare(`UPDATE services SET duration_min = MAX(15, duration_min + ?) WHERE id = ?
          RETURNING id, name, duration_min, price, active`)
        .bind(delta, serviceId)
        .first<AdminServiceItem>();
    },

    async listMasters() {
      const { results } = await db
        .prepare(`SELECT m.id, m.name, m.active,
            ROUND(AVG(r.rating), 1) AS avg_rating,
            COUNT(r.id) AS review_count
          FROM masters m
          LEFT JOIN salon_reviews r ON r.master_id = m.id
          GROUP BY m.id, m.name, m.active
          ORDER BY m.active DESC, m.name`)
        .all<AdminMasterItem>();
      return results;
    },

    async toggleMasterActive(masterId: number) {
      await db
        .prepare('UPDATE masters SET active = CASE WHEN active = 1 THEN 0 ELSE 1 END WHERE id = ?')
        .bind(masterId)
        .run();
    },

    async listMasterDaysOff(masterId: number, fromDateKey: string) {
      const { results } = await db
        .prepare('SELECT date FROM days_off WHERE master_id = ? AND date >= ? ORDER BY date')
        .bind(masterId, fromDateKey)
        .all<{ date: string }>();
      return results.map((row) => row.date);
    },

    async toggleMasterDayOff(masterId: number, dateKey: string) {
      const existing = await db
        .prepare('SELECT 1 FROM days_off WHERE master_id = ? AND date = ?')
        .bind(masterId, dateKey)
        .first();
      if (existing) {
        await db.prepare('DELETE FROM days_off WHERE master_id = ? AND date = ?').bind(masterId, dateKey).run();
        return false;
      }
      await db.prepare('INSERT INTO days_off(master_id, date) VALUES (?, ?)').bind(masterId, dateKey).run();
      return true;
    },
  };
}
