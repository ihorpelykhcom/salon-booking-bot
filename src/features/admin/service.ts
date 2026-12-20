import type {
  AdminCatalogRepository,
  AdminRepository,
  AdminService,
  AppointmentStatus,
  UpdatableAppointmentStatus,
} from './types.ts';

const ALLOWED_TRANSITIONS: Readonly<Record<AppointmentStatus, readonly UpdatableAppointmentStatus[]>> = {
  pending: ['confirmed', 'done', 'no_show', 'cancelled'],
  confirmed: ['done', 'no_show', 'cancelled'],
  done: [],
  cancelled: [],
  no_show: [],
};

const ALL_TARGET_STATUSES: ReadonlySet<string> = new Set<UpdatableAppointmentStatus>([
  'confirmed',
  'done',
  'cancelled',
  'no_show',
]);

function isUpdatableStatus(value: string): value is UpdatableAppointmentStatus {
  return ALL_TARGET_STATUSES.has(value);
}

export function canTransitionStatus(from: AppointmentStatus, to: UpdatableAppointmentStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function createAdminService(
  repository: AdminRepository,
  catalogRepository: AdminCatalogRepository,
): AdminService {
  return {
    getOverview: () => repository.getOverview(),
    getAnalytics: () => repository.getAnalytics(),
    listServices: () => catalogRepository.listServices(),
    findService: (serviceId) => catalogRepository.findService(serviceId),
    toggleServiceActive: (serviceId) => catalogRepository.toggleServiceActive(serviceId),
    adjustServicePrice: (serviceId, delta) => catalogRepository.adjustServicePrice(serviceId, delta),
    adjustServiceDuration: (serviceId, delta) => catalogRepository.adjustServiceDuration(serviceId, delta),
    listMasters: () => catalogRepository.listMasters(),
    toggleMasterActive: (masterId) => catalogRepository.toggleMasterActive(masterId),
    listMasterDaysOff: (masterId, fromDateKey) => catalogRepository.listMasterDaysOff(masterId, fromDateKey),
    toggleMasterDayOff: (masterId, dateKey) => catalogRepository.toggleMasterDayOff(masterId, dateKey),
    listAppointmentsPage: (filter, page, pageSize) => repository.listAppointmentsPage(filter, page, pageSize),
    findAppointmentById: (id) => repository.findAppointmentById(id),

    async changeAppointmentStatus(id, status) {
      if (!isUpdatableStatus(status)) return { ok: false, reason: 'invalid_status' };
      const appointment = await repository.findAppointmentById(id);
      if (!appointment) return { ok: false, reason: 'not_found' };
      if (!canTransitionStatus(appointment.status, status)) {
        return { ok: false, reason: 'invalid_transition' };
      }

      const allowedFrom: AppointmentStatus[] = status === 'confirmed' ? ['pending'] : ['pending', 'confirmed'];
      const updated = await repository.updateAppointmentStatus(id, status, allowedFrom);
      if (!updated) return { ok: false, reason: 'invalid_transition' };
      return { ok: true, appointment: { ...appointment, status } };
    },

    async updateClientNotes(appointmentId, notes) {
      const appointment = await repository.findAppointmentById(appointmentId);
      if (!appointment) return false;
      await repository.updateClientNotes(appointment.telegram_id, notes);
      return true;
    },
  };
}
