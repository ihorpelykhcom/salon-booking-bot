export type TelegramId = string | number;

export interface ServiceItem {
  id: number;
  name: string;
  duration_min: number;
  price: number;
}

export interface MasterItem {
  id: number;
  name: string;
  avg_rating?: number | null;
  review_count?: number;
}

export interface AvailableMaster extends MasterItem {
  duration_min: number;
}

export interface TimeWindow {
  start_min: number;
  end_min: number;
}

export interface BookedInterval {
  starts_at: string;
  ends_at: string;
}

export interface ScheduleData {
  workHoursByMaster: Map<number, Map<number, TimeWindow>>;
  breaksByMaster: Map<number, Map<number, TimeWindow[]>>;
  daysOffByMaster: Map<number, Set<string>>;
  appointmentsByMaster: Map<number, BookedInterval[]>;
}

export interface BookingSlot {
  masterId: number;
  masterName: string;
  startsAt: string;
  label: string;
}

export interface DateAvailability {
  dateKey: string;
  available: boolean;
}

export type BookingStep = 'master' | 'date' | 'time' | 'name' | 'phone' | 'edit_name' | 'edit_phone' | 'confirm';

export interface BookingDraft {
  telegram_id: string;
  service_id: number | null;
  master_id: number | null;
  any_master: number;
  starts_at: string | null;
  client_name: string | null;
  phone: string | null;
  step: BookingStep | null;
  reschedule_appointment_id: number | null;
}

export interface DraftUpdate {
  serviceId?: number | null;
  masterId?: number | null;
  anyMaster?: boolean;
  startsAt?: string | null;
  name?: string | null;
  phone?: string | null;
  step?: BookingStep | null;
  rescheduleAppointmentId?: number | null;
}

export interface ClientProfile {
  name: string;
  phone: string;
}

export interface RescheduleAppointment {
  id: number;
  telegram_id: string;
  master_id: number | null;
  service_id: number | null;
  service_name: string;
  service_price: number;
  master_name: string;
  starts_at: string;
  ends_at: string;
  client_name: string;
  client_phone: string;
}

export type StartRescheduleResult =
  | { ok: true; appointment: RescheduleAppointment; service: ServiceItem; draft: BookingDraft }
  | { ok: false; reason: 'not_found' | 'deadline' | 'unavailable' };

export type ConfirmAppointmentResult =
  | {
      ok: true;
      rescheduled: true;
      id: number;
      previousStartsAt: string;
      service: ServiceItem;
      master: MasterItem;
    }
  | {
      ok: true;
      rescheduled: false;
      id: number;
      service: ServiceItem;
      master: MasterItem;
    }
  | {
      ok: false;
      reason: 'unavailable' | 'occupied' | 'client_conflict' | 'not_found' | 'deadline';
    };

export interface BookingScheduleRepository {
  listActiveServices(): Promise<ServiceItem[]>;
  findActiveService(id: number): Promise<ServiceItem | null>;
  listMastersForService(serviceId: number): Promise<MasterItem[]>;
  listAvailableMasters(serviceId: number, masterId: number | null): Promise<AvailableMaster[]>;
  findMaster(id: number): Promise<MasterItem | null>;
  getScheduleData(
    masterIds: number[],
    firstDateKey: string,
    lastDateKey: string,
    options?: { excludeAppointmentId?: number | null },
  ): Promise<ScheduleData>;
}

export interface BookingDraftRepository {
  saveDraft(telegramId: TelegramId, values: DraftUpdate): Promise<BookingDraft>;
  getDraft(telegramId: TelegramId): Promise<BookingDraft | null>;
  clearDraft(telegramId: TelegramId): Promise<void>;
  findClient(telegramId: TelegramId): Promise<ClientProfile | null>;
  hasClientOverlap(
    telegramId: TelegramId,
    startsAt: string,
    endsAt: string,
    options?: { excludeAppointmentId?: number | null },
  ): Promise<boolean>;
  createAppointmentIfAvailable(draft: BookingDraft, service: ServiceItem, master: MasterItem): Promise<number | null>;
  finalizeBooking(telegramId: TelegramId, name: string, phone: string): Promise<void>;
  findAppointmentForReschedule(appointmentId: number, telegramId: TelegramId): Promise<RescheduleAppointment | null>;
  rescheduleAppointmentIfAvailable(
    appointmentId: number,
    telegramId: TelegramId,
    master: MasterItem,
    startsAt: string,
    endsAt: string,
  ): Promise<boolean>;
}

export type BookingRepository = BookingScheduleRepository & BookingDraftRepository;

export interface BookingService {
  listServices(): Promise<ServiceItem[]>;
  findService(id: number): Promise<ServiceItem | null>;
  listMasters(serviceId: number): Promise<MasterItem[]>;
  findMaster(id: number): Promise<MasterItem | null>;
  getDraft(telegramId: TelegramId): Promise<BookingDraft | null>;
  saveDraft(telegramId: TelegramId, values: DraftUpdate): Promise<BookingDraft>;
  clearDraft(telegramId: TelegramId): Promise<void>;
  findClient(telegramId: TelegramId): Promise<ClientProfile | null>;
  getAvailableDates(
    serviceId: number,
    selectedMasterId: number | null,
    options?: { now?: Date; excludeAppointmentId?: number | null },
  ): Promise<DateAvailability[]>;
  getSlotsForDate(
    serviceId: number,
    selectedMasterId: number | null,
    dateKey: string,
    options?: { now?: Date; excludeAppointmentId?: number | null },
  ): Promise<BookingSlot[]>;
  startReschedule(
    appointmentId: number,
    telegramId: TelegramId,
    options?: { now?: Date },
  ): Promise<StartRescheduleResult>;
  confirmAppointment(draft: BookingDraft, options?: { now?: Date }): Promise<ConfirmAppointmentResult>;
}
