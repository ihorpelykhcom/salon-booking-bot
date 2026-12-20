export interface IcsAppointmentInput {
  id: number;
  serviceName: string;
  masterName: string;
  startsAt: string | Date;
  endsAt: string | Date;
  location: string;
  description?: string;
}

function formatIcsUtc(value: string | Date): string {
  return new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

export function buildAppointmentIcs(input: IcsAppointmentInput, now: Date = new Date()): string {
  const summary = escapeIcsText(`${input.serviceName} — ${input.masterName}`);
  const location = escapeIcsText(input.location);
  const description = escapeIcsText(
    input.description ?? `Запис #${input.id}: ${input.serviceName}, майстер: ${input.masterName}`,
  );

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Salon Booking Bot//UK//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:appointment-${input.id}@salon-booking-bot`,
    `DTSTAMP:${formatIcsUtc(now)}`,
    `DTSTART:${formatIcsUtc(input.startsAt)}`,
    `DTEND:${formatIcsUtc(input.endsAt)}`,
    `SUMMARY:${summary}`,
    `LOCATION:${location}`,
    `DESCRIPTION:${description}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
