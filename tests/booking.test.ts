import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppointmentService } from '../src/features/appointments/service.ts';
import type { AppointmentRepository } from '../src/features/appointments/types.ts';
import { computeMasterSlotsForDate, createBookingService } from '../src/features/booking/service.ts';
import type { BookingDraft, BookingRepository, ScheduleData } from '../src/features/booking/types.ts';

const baseConfig = {
  timeZone: 'Europe/Kyiv',
  minLeadTimeMinutes: 120,
  maxDaysAhead: 3,
  cancelDeadlineHours: 3,
  slotStepMinutes: 30,
};

test('computeMasterSlotsForDate respects work hours, breaks, days off, lead time, and appointments', () => {
  // 2026-12-07 is Monday (weekday = 1), winter EET = UTC+2
  const scheduleData: ScheduleData = {
    workHoursByMaster: new Map([[1, new Map([[1, { start_min: 600, end_min: 780 }]])]]), // 10:00 - 13:00
    breaksByMaster: new Map([[1, new Map([[1, [{ start_min: 690, end_min: 720 }]]])]]), // 11:30 - 12:00
    daysOffByMaster: new Map(),
    appointmentsByMaster: new Map([
      [1, [{ starts_at: '2026-12-07T08:00:00.000Z', ends_at: '2026-12-07T09:00:00.000Z' }]], // 10:00 - 11:00 local
    ]),
  };

  // Now = 07:00 local (05:00Z) -> lead time 2h -> earliest 09:00 local
  const slots = computeMasterSlotsForDate(
    '2026-12-07',
    { id: 1, name: 'Ірина Коваль' },
    60,
    scheduleData,
    baseConfig,
    new Date('2026-12-07T05:00:00.000Z'),
  );

  // 10:00-11:00 booked, 10:30 overlaps booked, 11:00-12:00 overlaps break 11:30-12:00,
  // 11:30 overlaps break -> only 12:00-13:00 is free!
  assert.equal(slots.length, 1);
  assert.equal(slots[0].label, '12:00');
  assert.equal(slots[0].startsAt, '2026-12-07T10:00:00.000Z');
});

test('getSlotsForDate sorts slots chronologically across multiple masters', async () => {
  const repository = {
    async listAvailableMasters() {
      return [
        { id: 1, name: 'Ірина Коваль', duration_min: 60 },
        { id: 2, name: 'Олена Савчук', duration_min: 60 },
      ];
    },
    async getScheduleData(): Promise<ScheduleData> {
      return {
        workHoursByMaster: new Map([
          [1, new Map([[1, { start_min: 660, end_min: 720 }]])], // 11:00-12:00
          [2, new Map([[1, { start_min: 600, end_min: 660 }]])], // 10:00-11:00
        ]),
        breaksByMaster: new Map(),
        daysOffByMaster: new Map(),
        appointmentsByMaster: new Map(),
      };
    },
  } as unknown as BookingRepository;

  const service = createBookingService(repository, baseConfig);
  const slots = await service.getSlotsForDate(1, null, '2026-12-07', {
    now: new Date('2026-12-07T05:00:00.000Z'),
  });

  assert.deepEqual(
    slots.map((s) => `${s.label} ${s.masterName}`),
    ['10:00 Олена Савчук', '11:00 Ірина Коваль'],
  );
});

test('confirmAppointment distinguishes client_conflict from occupied', async () => {
  const repository = {
    findActiveService: async () => ({ id: 1, name: 'Стрижка', duration_min: 60, price: 700 }),
    findMaster: async () => ({ id: 1, name: 'Ірина' }),
    listAvailableMasters: async () => [{ id: 1, name: 'Ірина', duration_min: 60 }],
    getScheduleData: async (): Promise<ScheduleData> => ({
      workHoursByMaster: new Map([[1, new Map([[1, { start_min: 600, end_min: 720 }]])]]),
      breaksByMaster: new Map(),
      daysOffByMaster: new Map(),
      appointmentsByMaster: new Map(),
    }),
    hasClientOverlap: async () => true,
  } as unknown as BookingRepository;

  const service = createBookingService(repository, baseConfig);
  const draft: BookingDraft = {
    telegram_id: '123',
    service_id: 1,
    master_id: 1,
    any_master: 0,
    starts_at: '2026-12-07T08:00:00.000Z',
    client_name: 'Анна',
    phone: '+380671234567',
    step: 'confirm',
    reschedule_appointment_id: null,
  };
  const result = await service.confirmAppointment(draft, {
    now: new Date('2026-12-07T05:00:00.000Z'),
  });

  assert.deepEqual(result, { ok: false, reason: 'client_conflict' });
});

test('appointmentService.cancel enforces cancelDeadlineHours', async () => {
  let cancelCalled = false;
  const repository = {
    findActiveForClient: async () => ({
      id: 42,
      service_id: 1,
      master_id: 1,
      service_name: 'Стрижка',
      master_name: 'Ірина',
      starts_at: '2026-12-07T10:00:00.000Z',
      ends_at: '2026-12-07T11:00:00.000Z',
      client_name: 'Анна',
      client_phone: '+380671234567',
    }),
    cancel: async () => {
      cancelCalled = true;
      return true;
    },
  } as unknown as AppointmentRepository;

  const service = createAppointmentService(repository, baseConfig);

  // 2 hours before -> rejected
  const tooLate = await service.cancel(42, '123', { now: new Date('2026-12-07T08:00:00.000Z') });
  assert.equal(tooLate.ok, false);
  if (!tooLate.ok) assert.equal(tooLate.reason, 'deadline');
  assert.equal(cancelCalled, false);

  // 4 hours before -> allowed
  const ok = await service.cancel(42, '123', { now: new Date('2026-12-07T06:00:00.000Z') });
  assert.equal(ok.ok, true);
  assert.equal(cancelCalled, true);
});
