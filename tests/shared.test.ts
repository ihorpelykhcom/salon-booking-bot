import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDateKeyOffset,
  getLocalDateKey,
  getUtcRangeEnvelope,
  getWeekday,
  localTimeToUtc,
} from '../src/shared/date-time.ts';
import { normalizePhone } from '../src/shared/phone.ts';
import { createBackendDB } from '../src/shared/backend-db.ts';

test('localTimeToUtc converts winter and summer Europe/Kyiv times accurately', () => {
  // Winter (EET = UTC+2): 2026-01-15 10:00 -> 08:00Z
  const winter = localTimeToUtc('2026-01-15', 600, 'Europe/Kyiv');
  assert.equal(winter?.toISOString(), '2026-01-15T08:00:00.000Z');

  // Summer (EEST = UTC+3): 2026-07-15 10:00 -> 07:00Z
  const summer = localTimeToUtc('2026-07-15', 600, 'Europe/Kyiv');
  assert.equal(summer?.toISOString(), '2026-07-15T07:00:00.000Z');

  // Spring forward nonexistent hour in Kyiv: 2026-03-29 03:30 does not exist
  const nonexistent = localTimeToUtc('2026-03-29', 3 * 60 + 30, 'Europe/Kyiv');
  assert.equal(nonexistent, null);
});

test('getDateKeyOffset and getWeekday compute calendar dates reliably', () => {
  const now = new Date('2026-12-07T12:00:00.000Z'); // Monday
  assert.equal(getLocalDateKey(now, 'Europe/Kyiv'), '2026-12-07');
  assert.equal(getDateKeyOffset(0, 'Europe/Kyiv', now), '2026-12-07');
  assert.equal(getDateKeyOffset(2, 'Europe/Kyiv', now), '2026-12-09');
  assert.equal(getWeekday('2026-12-07'), 1); // Monday
  assert.equal(getWeekday('2026-12-13'), 0); // Sunday
});

test('getUtcRangeEnvelope creates conservative SQL bounds', () => {
  const { startUtc, endUtc } = getUtcRangeEnvelope('2026-12-07', '2026-12-07');
  assert.equal(startUtc, '2026-12-06T00:00:00.000Z');
  assert.equal(endUtc, '2026-12-09T00:00:00.000Z');
});

test('normalizePhone normalizes Ukrainian and international numbers to E.164', () => {
  assert.equal(normalizePhone('067 123-45-67'), '+380671234567');
  assert.equal(normalizePhone('380671234567'), '+380671234567');
  assert.equal(normalizePhone('+38 (067) 123 45 67'), '+380671234567');
  assert.equal(normalizePhone('+48 500 600 700'), '+48500600700');
  assert.equal(normalizePhone('12345'), null);
  assert.equal(normalizePhone('abc'), null);
});

test('createBackendDB.batch infers statement modes and normalizes omitted results', async () => {
  const originalFetch = globalThis.fetch;
  let capturedModes: string[] = [];

  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const parsed = JSON.parse(String(init?.body ?? '{}')) as { statements: { mode: string }[] };
    capturedModes = parsed.statements.map((s) => s.mode);
    return new Response(
      JSON.stringify({
        results: [
          { success: true, meta: { changes: 0, last_row_id: 0, rows_read: 0, rows_returned: 0 } },
          { success: true, results: [{ id: 1 }], meta: { changes: 0, last_row_id: 0, rows_read: 1, rows_returned: 1 } },
          { success: true, meta: { changes: 1, last_row_id: 5, rows_read: 0, rows_returned: 0 } },
        ],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }) as typeof fetch;

  try {
    const db = createBackendDB({
      bot: 'salon-booking-bot',
      backendApiUrl: 'https://demo.api.example.com',
      internalApiSecret: 'test-secret',
    });
    const res = await db.batch([
      db.prepare('SELECT id FROM appointments'),
      db.prepare('UPDATE appointments SET status = ? RETURNING id').bind('confirmed'),
      db.prepare('DELETE FROM booking_drafts WHERE telegram_id = ?').bind('1'),
    ]);

    assert.deepEqual(capturedModes, ['all', 'all', 'run']);
    assert.deepEqual(res[0].results, []);
    assert.deepEqual(res[1].results, [{ id: 1 }]);
    assert.deepEqual(res[2].results, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
