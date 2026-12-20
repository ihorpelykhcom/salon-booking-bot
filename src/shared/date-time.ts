export interface UtcRangeEnvelope {
  startUtc: string;
  endUtc: string;
}

export function getLocalDateKey(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function getDateKeyOffset(offset: number, timeZone: string, now: Date = new Date()): string {
  const dateKey = getLocalDateKey(now, timeZone);
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + offset)).toISOString().slice(0, 10);
}

export function getWeekday(dateKey: string): number {
  return new Date(`${dateKey}T12:00:00Z`).getUTCDay();
}

export function localTimeToUtc(dateKey: string, minuteOfDay: number, timeZone: string): Date | null {
  const [year, month, day] = dateKey.split('-').map(Number);
  const desired = Date.UTC(year, month - 1, day, Math.floor(minuteOfDay / 60), minuteOfDay % 60);
  let timestamp = desired;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(timestamp));
    const value = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    timestamp += desired - Date.UTC(+value.year, +value.month - 1, +value.day, +value.hour, +value.minute);
  }

  const result = new Date(timestamp);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(result);
  const value = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const actualDate = `${value.year}-${value.month}-${value.day}`;
  return actualDate === dateKey && +value.hour * 60 + +value.minute === minuteOfDay ? result : null;
}

export function formatDateTime(isoDate: string | Date, timeZone: string): string {
  return new Intl.DateTimeFormat('uk-UA', {
    timeZone, dateStyle: 'long', timeStyle: 'short',
  }).format(new Date(isoDate));
}

export function formatTime(isoDate: string | Date, timeZone: string): string {
  return new Intl.DateTimeFormat('uk-UA', {
    timeZone, hour: '2-digit', minute: '2-digit',
  }).format(new Date(isoDate));
}

export function formatCalendarDate(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  return new Intl.DateTimeFormat('uk-UA', {
    timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short',
  }).format(date);
}

/**
 * Returns a conservative UTC ISO envelope covering [firstDateKey, lastDateKey]
 * in any IANA time zone (UTC-12..UTC+14), suitable for SQL range filtering.
 */
export function normalizeIso(value: string | Date): string {
  return new Date(value).toISOString();
}

export function getUtcRangeEnvelope(firstDateKey: string, lastDateKey: string): UtcRangeEnvelope {
  const [y1, m1, d1] = firstDateKey.split('-').map(Number);
  const [y2, m2, d2] = lastDateKey.split('-').map(Number);
  const startUtc = new Date(Date.UTC(y1, m1 - 1, d1 - 1, 0, 0, 0)).toISOString();
  const endUtc = new Date(Date.UTC(y2, m2 - 1, d2 + 2, 0, 0, 0)).toISOString();
  return { startUtc, endUtc };
}
