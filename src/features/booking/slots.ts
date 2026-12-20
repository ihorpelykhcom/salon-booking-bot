import type { AppConfig } from '../../config/env.ts';
import { formatTime, getWeekday, localTimeToUtc, normalizeIso } from '../../shared/date-time.ts';
import type { BookingSlot, MasterItem, ScheduleData } from './types.ts';

export type SlotConfig = Pick<AppConfig, 'timeZone' | 'minLeadTimeMinutes' | 'slotStepMinutes'>;

export function computeMasterSlotsForDate(
  dateKey: string,
  master: MasterItem,
  durationMin: number,
  scheduleData: ScheduleData,
  config: SlotConfig,
  now: Date = new Date(),
): BookingSlot[] {
  const daysOff = scheduleData.daysOffByMaster.get(master.id);
  if (daysOff?.has(dateKey)) return [];

  const weekday = getWeekday(dateKey);
  const workHours = scheduleData.workHoursByMaster.get(master.id)?.get(weekday);
  if (!workHours) return [];

  const breaks = scheduleData.breaksByMaster.get(master.id)?.get(weekday) ?? [];
  const appointments = scheduleData.appointmentsByMaster.get(master.id) ?? [];
  const earliestStart = now.getTime() + config.minLeadTimeMinutes * 60_000;
  const slots: BookingSlot[] = [];

  for (
    let minute = workHours.start_min;
    minute + durationMin <= workHours.end_min;
    minute += config.slotStepMinutes
  ) {
    const overlapsBreak = breaks.some(
      (pause) => minute < pause.end_min && pause.start_min < minute + durationMin,
    );
    if (overlapsBreak) continue;

    const startsAt = localTimeToUtc(dateKey, minute, config.timeZone);
    if (!startsAt || startsAt.getTime() < earliestStart) continue;

    const startsAtIso = startsAt.toISOString();
    const endsAtIso = new Date(startsAt.getTime() + durationMin * 60_000).toISOString();
    const overlapsAppointment = appointments.some((appointment) => {
      const apptStart = normalizeIso(appointment.starts_at);
      const apptEnd = normalizeIso(appointment.ends_at);
      return startsAtIso < apptEnd && apptStart < endsAtIso;
    });
    if (overlapsAppointment) continue;

    slots.push({
      masterId: master.id,
      masterName: master.name,
      startsAt: startsAtIso,
      label: formatTime(startsAt, config.timeZone),
    });
  }

  return slots;
}
