export type AppointmentStatus = 'pending' | 'confirmed' | 'done' | 'cancelled' | 'no_show';
export type UpdatableAppointmentStatus = 'confirmed' | 'done' | 'cancelled' | 'no_show';
export type AppointmentFilter = 'upcoming' | 'all' | 'cancelled' | 'done';

export interface AdminAppointmentSummary {
  id: number;
  client_name: string;
  client_phone: string;
  service_name: string;
  master_name: string;
  starts_at: string;
  status: AppointmentStatus;
}

export interface AdminAppointmentListItem extends AdminAppointmentSummary {
  telegram_id: string;
  confirmed_by_client_at: string | null;
}

export interface AdminAppointmentDetail extends AdminAppointmentListItem {
  service_id: number | null;
  master_id: number | null;
  service_price: number;
  client_notes: string | null;
}

export interface AdminOverview {
  activeServices: number;
  activeMasters: number;
  upcomingAppointments: number;
  recentAppointments: AdminAppointmentSummary[];
}

export interface AdminAnalytics {
  doneCount: number;
  cancelledCount: number;
  noShowCount: number;
  upcomingCount: number;
  revenue: number;
}

export interface AdminServiceItem {
  id: number;
  name: string;
  duration_min: number;
  price: number;
  active: number;
}

export interface AdminMasterItem {
  id: number;
  name: string;
  active: number;
  avg_rating: number | null;
  review_count: number;
}

export interface AppointmentsPage {
  total: number;
  page: number;
  totalPages: number;
  items: AdminAppointmentListItem[];
}

export type ChangeStatusResult =
  | { ok: true; appointment: AdminAppointmentDetail }
  | { ok: false; reason: 'invalid_status' | 'not_found' | 'invalid_transition' };

export interface AdminRepository {
  getOverview(now?: Date): Promise<AdminOverview>;
  getAnalytics(): Promise<AdminAnalytics>;
  listAppointmentsPage(
    filter: AppointmentFilter,
    page?: number,
    pageSize?: number,
    now?: Date,
  ): Promise<AppointmentsPage>;
  findAppointmentById(id: number): Promise<AdminAppointmentDetail | null>;
  updateAppointmentStatus(
    id: number,
    status: UpdatableAppointmentStatus,
    allowedFrom: readonly AppointmentStatus[],
  ): Promise<boolean>;
  updateClientNotes(telegramId: string, notes: string): Promise<void>;
}

export interface AdminCatalogRepository {
  listServices(): Promise<AdminServiceItem[]>;
  findService(serviceId: number): Promise<AdminServiceItem | null>;
  toggleServiceActive(serviceId: number): Promise<void>;
  adjustServicePrice(serviceId: number, delta: number): Promise<AdminServiceItem | null>;
  adjustServiceDuration(serviceId: number, delta: number): Promise<AdminServiceItem | null>;
  listMasters(): Promise<AdminMasterItem[]>;
  toggleMasterActive(masterId: number): Promise<void>;
  listMasterDaysOff(masterId: number, fromDateKey: string): Promise<string[]>;
  toggleMasterDayOff(masterId: number, dateKey: string): Promise<boolean>;
}

export interface AdminService {
  getOverview(): Promise<AdminOverview>;
  getAnalytics(): Promise<AdminAnalytics>;
  listServices(): Promise<AdminServiceItem[]>;
  findService(serviceId: number): Promise<AdminServiceItem | null>;
  toggleServiceActive(serviceId: number): Promise<void>;
  adjustServicePrice(serviceId: number, delta: number): Promise<AdminServiceItem | null>;
  adjustServiceDuration(serviceId: number, delta: number): Promise<AdminServiceItem | null>;
  listMasters(): Promise<AdminMasterItem[]>;
  toggleMasterActive(masterId: number): Promise<void>;
  listMasterDaysOff(masterId: number, fromDateKey: string): Promise<string[]>;
  toggleMasterDayOff(masterId: number, dateKey: string): Promise<boolean>;
  listAppointmentsPage(
    filter: AppointmentFilter,
    page?: number,
    pageSize?: number,
  ): Promise<AppointmentsPage>;
  findAppointmentById(id: number): Promise<AdminAppointmentDetail | null>;
  changeAppointmentStatus(id: number, status: string): Promise<ChangeStatusResult>;
  updateClientNotes(appointmentId: number, notes: string): Promise<boolean>;
}
