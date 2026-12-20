export const bookingCallback = {
  service: (id: number): string => `svc:${id}`,
  master: (id: number): string => `mst:${id}`,
  anyMaster: 'mst:any',
  day: (dateKey: string): string => `day:${dateKey}`,
  dayPage: (dateKey: string, page: number): string => `dayp:${dateKey}:${page}`,
  slot: (masterId: number, startsAtIso: string): string =>
    `slot:${masterId}:${Math.floor(new Date(startsAtIso).getTime() / 60_000)}`,
  backToServices: 'bk:svc',
  backToMasters: 'bk:mst',
  backToDates: 'bk:dates',
  backToSlots: (dateKey: string): string => `bk:time:${dateKey}`,
  editName: 'bk:edit_name',
  editPhone: 'bk:edit_phone',
  confirm: 'bk:confirm',
  discard: 'bk:discard',
  unavailable: 'bk:noop',
} as const;

export const bookingCallbackPattern = {
  service: /^svc:(\d+)$/,
  master: /^mst:(\d+|any)$/,
  day: /^day:(\d{4}-\d{2}-\d{2})$/,
  dayPage: /^dayp:(\d{4}-\d{2}-\d{2}):(\d+)$/,
  slot: /^slot:(\d+):(\d+)$/,
  backToSlots: /^bk:time:(\d{4}-\d{2}-\d{2})$/,
} as const;

export function epochMinutesToIso(epochMinutes: string | number): string {
  return new Date(Number(epochMinutes) * 60_000).toISOString();
}
