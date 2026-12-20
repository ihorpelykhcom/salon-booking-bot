import { createBookingDraftRepository } from './draft-repository.ts';
import { createBookingScheduleRepository } from './schedule-repository.ts';
import type { BookingRepository } from './types.ts';

export function createBookingRepository(db: D1Database): BookingRepository {
  return {
    ...createBookingScheduleRepository(db),
    ...createBookingDraftRepository(db),
  };
}
