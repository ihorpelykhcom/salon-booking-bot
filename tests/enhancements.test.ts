import test from 'node:test';
import assert from 'node:assert/strict';
import { canTransitionStatus } from '../src/features/admin/service.ts';
import { createBookingService } from '../src/features/booking/service.ts';
import type { BookingDraft, BookingRepository, ScheduleData } from '../src/features/booking/types.ts';
import { getReminderHeading } from '../src/features/reminders/service.ts';
import { buildAppointmentIcs } from '../src/shared/ics.ts';

const baseConfig = {
  timeZone: 'Europe/Kyiv',
  minLeadTimeMinutes: 120,
  maxDaysAhead: 3,
  cancelDeadlineHours: 3,
  slotStepMinutes: 30,
};

test('getSlotsForDate and confirmAppointment enforce maxDaysAhead', async () => {
  const now = new Date('2026-12-07T08:00:00.000Z'); // 2026-12-07 in Kyiv
  const farDateKey = '2026-12-15'; // 8 days ahead (> maxDaysAhead = 3)
  const farStartsAt = '2026-12-15T09:00:00.000Z';

  const repository = {
    findActiveService: async () => ({ id: 1, name: 'Стрижка', duration_min: 60, price: 700 }),
    findMaster: async () => ({ id: 1, name: 'Ірина' }),
    listAvailableMasters: async () => [{ id: 1, name: 'Ірина', duration_min: 60 }],
    getScheduleData: async (): Promise<ScheduleData> => ({
      workHoursByMaster: new Map([[1, new Map([[2, { start_min: 600, end_min: 1080 }]])]]),
      breaksByMaster: new Map(),
      daysOffByMaster: new Map(),
      appointmentsByMaster: new Map(),
    }),
  } as unknown as BookingRepository;

  const service = createBookingService(repository, baseConfig);

  const slots = await service.getSlotsForDate(1, 1, farDateKey, { now });
  assert.deepEqual(slots, []);

  const draft: BookingDraft = {
    telegram_id: '123',
    service_id: 1,
    master_id: 1,
    any_master: 0,
    starts_at: farStartsAt,
    client_name: 'Анна',
    phone: '+380671234567',
    step: 'confirm',
    reschedule_appointment_id: null,
  };
  const result = await service.confirmAppointment(draft, { now });
  assert.deepEqual(result, { ok: false, reason: 'unavailable' });
});

test('canTransitionStatus allows only valid admin transitions', () => {
  assert.equal(canTransitionStatus('pending', 'confirmed'), true);
  assert.equal(canTransitionStatus('pending', 'done'), true);
  assert.equal(canTransitionStatus('pending', 'no_show'), true);
  assert.equal(canTransitionStatus('pending', 'cancelled'), true);

  assert.equal(canTransitionStatus('confirmed', 'done'), true);
  assert.equal(canTransitionStatus('confirmed', 'no_show'), true);
  assert.equal(canTransitionStatus('confirmed', 'cancelled'), true);
  assert.equal(canTransitionStatus('confirmed', 'confirmed'), false);

  assert.equal(canTransitionStatus('done', 'cancelled'), false);
  assert.equal(canTransitionStatus('done', 'no_show'), false);
  assert.equal(canTransitionStatus('cancelled', 'done'), false);
  assert.equal(canTransitionStatus('cancelled', 'cancelled'), false);
  assert.equal(canTransitionStatus('no_show', 'done'), false);
});

test('buildAppointmentIcs produces valid RFC 5545 VCALENDAR output', () => {
  const ics = buildAppointmentIcs(
    {
      id: 77,
      serviceName: 'Стрижка, укладка; догляд',
      masterName: 'Ірина Коваль',
      startsAt: '2026-12-07T08:00:00.000Z',
      endsAt: '2026-12-07T09:00:00.000Z',
      location: 'Київ, вул. Хрещатик 1',
    },
    new Date('2026-12-06T12:00:00.000Z'),
  );

  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /BEGIN:VEVENT\r\n/);
  assert.match(ics, /UID:appointment-77@salon-booking-bot\r\n/);
  assert.match(ics, /DTSTAMP:20261206T120000Z\r\n/);
  assert.match(ics, /DTSTART:20261207T080000Z\r\n/);
  assert.match(ics, /DTEND:20261207T090000Z\r\n/);
  assert.match(ics, /SUMMARY:Стрижка\\, укладка\\; догляд — Ірина Коваль\r\n/);
  assert.match(ics, /LOCATION:Київ\\, вул\. Хрещатик 1\r\n/);
  assert.match(ics, /END:VEVENT\r\nEND:VCALENDAR\r\n$/);
});

test('getReminderHeading chooses today vs tomorrow vs 2h copy accurately', () => {
  // 2026-12-07 07:00 Kyiv (05:00Z)
  const now = new Date('2026-12-07T05:00:00.000Z');
  assert.equal(
    getReminderHeading('reminder_24h_sent_at', '2026-12-07T15:00:00.000Z', 'Europe/Kyiv', now),
    'Нагадування про запис сьогодні',
  );
  assert.equal(
    getReminderHeading('reminder_24h_sent_at', '2026-12-08T08:00:00.000Z', 'Europe/Kyiv', now),
    'Нагадування про запис завтра',
  );
  assert.equal(
    getReminderHeading('reminder_2h_sent_at', '2026-12-07T06:30:00.000Z', 'Europe/Kyiv', now),
    'Скоро ваш візит',
  );
});
