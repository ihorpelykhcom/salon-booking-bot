export type TelegramId = string | number;

export interface UpcomingClientAppointment {
  id: number;
  service_name: string;
  service_price: number;
  master_name: string;
  starts_at: string;
  status: string;
  confirmed_by_client_at: string | null;
}

export interface ActiveClientAppointment {
  id: number;
  service_id: number | null;
  master_id: number | null;
  service_name: string;
  master_name: string;
  starts_at: string;
  ends_at: string;
  client_name: string;
  client_phone: string;
}

export type CancelEligibilityResult =
  | { ok: true; appointment: ActiveClientAppointment }
  | { ok: false; reason: 'not_found' }
  | { ok: false; reason: 'deadline'; appointment: ActiveClientAppointment };

export type ConfirmAttendanceResult =
  | { ok: true; appointment: ActiveClientAppointment }
  | { ok: false; reason: 'not_found' };

export interface AppointmentRepository {
  listUpcomingForClient(telegramId: TelegramId, now?: Date): Promise<UpcomingClientAppointment[]>;
  findActiveForClient(appointmentId: number, telegramId: TelegramId): Promise<ActiveClientAppointment | null>;
  cancel(appointmentId: number, telegramId: TelegramId): Promise<boolean>;
  confirmAttendance(appointmentId: number, telegramId: TelegramId): Promise<boolean>;
}

export interface AppointmentService {
  listUpcoming(telegramId: TelegramId, now?: Date): Promise<UpcomingClientAppointment[]>;
  checkCancelEligibility(
    appointmentId: number,
    telegramId: TelegramId,
    options?: { now?: Date },
  ): Promise<CancelEligibilityResult>;
  cancel(
    appointmentId: number,
    telegramId: TelegramId,
    options?: { now?: Date },
  ): Promise<CancelEligibilityResult>;
  confirmAttendance(appointmentId: number, telegramId: TelegramId): Promise<ConfirmAttendanceResult>;
}
