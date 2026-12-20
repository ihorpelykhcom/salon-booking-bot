import type { AppConfig } from '../../config/env.ts';
import { getDateKeyOffset, getLocalDateKey, normalizeIso } from '../../shared/date-time.ts';
import { computeMasterSlotsForDate } from './slots.ts';
import type { BookingRepository, BookingService, BookingSlot } from './types.ts';

export { computeMasterSlotsForDate } from './slots.ts';

export type BookingServiceConfig = Pick<
  AppConfig,
  'timeZone' | 'minLeadTimeMinutes' | 'maxDaysAhead' | 'cancelDeadlineHours' | 'slotStepMinutes'
>;

export function createBookingService(
  repository: BookingRepository,
  config: BookingServiceConfig,
): BookingService {
  return {
    listServices: () => repository.listActiveServices(),
    findService: (id) => repository.findActiveService(id),
    listMasters: (serviceId) => repository.listMastersForService(serviceId),
    findMaster: (id) => repository.findMaster(id),
    getDraft: (telegramId) => repository.getDraft(telegramId),
    saveDraft: (telegramId, values) => repository.saveDraft(telegramId, values),
    clearDraft: (telegramId) => repository.clearDraft(telegramId),
    findClient: (telegramId) => repository.findClient(telegramId),

    async getAvailableDates(serviceId, selectedMasterId, { now = new Date(), excludeAppointmentId = null } = {}) {
      const dateKeys = Array.from(
        { length: config.maxDaysAhead + 1 },
        (_, offset) => getDateKeyOffset(offset, config.timeZone, now),
      );
      const masters = await repository.listAvailableMasters(serviceId, selectedMasterId);
      if (!masters.length) {
        return dateKeys.map((dateKey) => ({ dateKey, available: false }));
      }

      const scheduleData = await repository.getScheduleData(
        masters.map((m) => m.id),
        dateKeys[0],
        dateKeys[dateKeys.length - 1],
        { excludeAppointmentId },
      );

      return dateKeys.map((dateKey) => {
        const available = masters.some(
          (master) => computeMasterSlotsForDate(dateKey, master, master.duration_min, scheduleData, config, now).length > 0,
        );
        return { dateKey, available };
      });
    },

    async getSlotsForDate(serviceId, selectedMasterId, dateKey, { now = new Date(), excludeAppointmentId = null } = {}) {
      const firstDate = getDateKeyOffset(0, config.timeZone, now);
      const lastDate = getDateKeyOffset(config.maxDaysAhead, config.timeZone, now);
      if (dateKey < firstDate || dateKey > lastDate) return [];

      const masters = await repository.listAvailableMasters(serviceId, selectedMasterId);
      if (!masters.length) return [];

      const scheduleData = await repository.getScheduleData(
        masters.map((m) => m.id),
        dateKey,
        dateKey,
        { excludeAppointmentId },
      );

      const slots: BookingSlot[] = [];
      for (const master of masters) {
        slots.push(
          ...computeMasterSlotsForDate(dateKey, master, master.duration_min, scheduleData, config, now),
        );
      }

      slots.sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.masterName.localeCompare(b.masterName));
      return slots;
    },

    async startReschedule(appointmentId, telegramId, { now = new Date() } = {}) {
      const appointment = await repository.findAppointmentForReschedule(appointmentId, telegramId);
      if (!appointment) return { ok: false, reason: 'not_found' };

      const deadlineMs = config.cancelDeadlineHours * 60 * 60 * 1000;
      if (new Date(appointment.starts_at).getTime() - now.getTime() < deadlineMs) {
        return { ok: false, reason: 'deadline' };
      }

      if (!appointment.service_id) return { ok: false, reason: 'unavailable' };
      const service = await repository.findActiveService(appointment.service_id);
      if (!service) return { ok: false, reason: 'unavailable' };

      const masters = await repository.listMastersForService(service.id);
      if (!masters.length) return { ok: false, reason: 'unavailable' };

      const masterStillActive = masters.some((m) => m.id === appointment.master_id);
      const masterId = masterStillActive ? appointment.master_id : null;
      const anyMaster = !masterStillActive;

      const draft = await repository.saveDraft(telegramId, {
        serviceId: service.id,
        masterId,
        anyMaster,
        startsAt: null,
        name: appointment.client_name,
        phone: appointment.client_phone,
        step: 'date',
        rescheduleAppointmentId: appointment.id,
      });

      return { ok: true, appointment, service, draft };
    },

    async confirmAppointment(draft, { now = new Date() } = {}) {
      if (!draft.service_id || !draft.master_id || !draft.starts_at || !draft.client_name || !draft.phone) {
        return { ok: false, reason: 'unavailable' };
      }
      const service = await repository.findActiveService(draft.service_id);
      const master = await repository.findMaster(draft.master_id);
      if (!service || !master) return { ok: false, reason: 'unavailable' };

      const excludeAppointmentId = draft.reschedule_appointment_id || null;
      const startsAtIso = normalizeIso(draft.starts_at);
      const dateKey = getLocalDateKey(new Date(startsAtIso), config.timeZone);
      const firstDate = getDateKeyOffset(0, config.timeZone, now);
      const lastDate = getDateKeyOffset(config.maxDaysAhead, config.timeZone, now);
      if (dateKey < firstDate || dateKey > lastDate) {
        return { ok: false, reason: 'unavailable' };
      }

      const offeredSlots = await this.getSlotsForDate(service.id, master.id, dateKey, { now, excludeAppointmentId });
      if (!offeredSlots.some((slot) => normalizeIso(slot.startsAt) === startsAtIso)) {
        return { ok: false, reason: 'occupied' };
      }

      const endsAt = new Date(new Date(startsAtIso).getTime() + service.duration_min * 60_000).toISOString();
      const hasClientConflict = await repository.hasClientOverlap(
        draft.telegram_id,
        startsAtIso,
        endsAt,
        { excludeAppointmentId },
      );
      if (hasClientConflict) {
        return { ok: false, reason: 'client_conflict' };
      }

      if (excludeAppointmentId) {
        const existing = await repository.findAppointmentForReschedule(excludeAppointmentId, draft.telegram_id);
        if (!existing) return { ok: false, reason: 'not_found' };
        const deadlineMs = config.cancelDeadlineHours * 60 * 60 * 1000;
        if (new Date(existing.starts_at).getTime() - now.getTime() < deadlineMs) {
          return { ok: false, reason: 'deadline' };
        }
        const updated = await repository.rescheduleAppointmentIfAvailable(
          excludeAppointmentId,
          draft.telegram_id,
          master,
          startsAtIso,
          endsAt,
        );
        if (!updated) {
          const conflictNow = await repository.hasClientOverlap(
            draft.telegram_id,
            startsAtIso,
            endsAt,
            { excludeAppointmentId },
          );
          return { ok: false, reason: conflictNow ? 'client_conflict' : 'occupied' };
        }
        await repository.clearDraft(draft.telegram_id);
        return {
          ok: true,
          rescheduled: true,
          id: excludeAppointmentId,
          previousStartsAt: existing.starts_at,
          service,
          master,
        };
      }

      const normalizedDraft = { ...draft, starts_at: startsAtIso };
      const id = await repository.createAppointmentIfAvailable(normalizedDraft, service, master);
      if (!id) {
        const conflictNow = await repository.hasClientOverlap(draft.telegram_id, startsAtIso, endsAt);
        return { ok: false, reason: conflictNow ? 'client_conflict' : 'occupied' };
      }

      await repository.finalizeBooking(draft.telegram_id, draft.client_name, draft.phone);
      return { ok: true, rescheduled: false, id, service, master };
    },
  };
}
