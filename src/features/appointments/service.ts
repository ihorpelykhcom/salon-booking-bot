import type { AppConfig } from '../../config/env.ts';
import type { AppointmentRepository, AppointmentService } from './types.ts';

export function createAppointmentService(
  repository: AppointmentRepository,
  config: Pick<AppConfig, 'cancelDeadlineHours'>,
): AppointmentService {
  const isBeforeDeadline = (startsAt: string, now: Date): boolean => {
    const deadlineMs = config.cancelDeadlineHours * 60 * 60 * 1000;
    return new Date(startsAt).getTime() - now.getTime() >= deadlineMs;
  };

  return {
    listUpcoming: (telegramId, now = new Date()) => repository.listUpcomingForClient(telegramId, now),

    async checkCancelEligibility(appointmentId, telegramId, { now = new Date() } = {}) {
      const appointment = await repository.findActiveForClient(appointmentId, telegramId);
      if (!appointment) return { ok: false, reason: 'not_found' };
      if (!isBeforeDeadline(appointment.starts_at, now)) {
        return { ok: false, reason: 'deadline', appointment };
      }
      return { ok: true, appointment };
    },

    async cancel(appointmentId, telegramId, { now = new Date() } = {}) {
      const check = await this.checkCancelEligibility(appointmentId, telegramId, { now });
      if (!check.ok) return check;
      const cancelled = await repository.cancel(appointmentId, telegramId);
      if (!cancelled) return { ok: false, reason: 'not_found' };
      return { ok: true, appointment: check.appointment };
    },

    async confirmAttendance(appointmentId, telegramId) {
      const appointment = await repository.findActiveForClient(appointmentId, telegramId);
      if (!appointment) return { ok: false, reason: 'not_found' };
      await repository.confirmAttendance(appointmentId, telegramId);
      return { ok: true, appointment };
    },
  };
}
