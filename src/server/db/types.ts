import type {
  AppointmentRecord,
  AppointmentStatus,
  AppointmentType,
  AuditLogRecord,
  BookingSource,
  ClinicSettingsRecord,
  ConsultationRecord,
  DailyStatsSummary,
  Gender,
  InventoryTransactionRecord,
  InventoryTxType,
  MedicineRecord,
  NotificationRecord,
  PatientBasic,
  PatientCategory,
  PaymentCategory,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  PharmacySaleRecord,
  PrescribedMedicine,
  PrescriptionRecord,
  UserDTO,
  UserRole,
  WhatsAppMessageRecord,
} from '../../shared/types';

export interface StoredUser extends UserDTO {
  passwordHash: string;
}

export interface CreateUserInput {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  active?: boolean;
  specialization?: string;
  qualification?: string;
  registrationNumber?: string;
  phone?: string;
}

export interface CreatePatientInput {
  fullName: string;
  mobile: string;
  age: number;
  dateOfBirth?: string;
  gender: Gender;
  address: string;
  category?: PatientCategory;
}

export interface CreateAppointmentInput {
  patientId: string;
  doctorId: string;
  date: string;
  timeSlot: string;
  bookingSource: BookingSource;
  appointmentType: AppointmentType;
  notes?: string;
  createdByUserId?: string;
}

export interface SaveConsultationInput {
  appointmentId: string;
  patientId: string;
  doctorId: string;
  symptoms: string;
  observations: string;
  diagnosis: string;
  treatmentPlan: string;
  medicines: PrescribedMedicine[];
  followUpDate?: string;
  doctorPrivateNotes: string;
  consultationFee: number;
  status: 'DRAFT' | 'COMPLETED';
  paymentMethod?: PaymentMethod;
  paymentStatus?: PaymentStatus;
}

export interface CreateMedicineInput {
  name: string;
  genericName?: string;
  manufacturer: string;
  batchNumber: string;
  purchasePrice: number;
  sellingPrice: number;
  availableStock: number;
  minimumStock: number;
  expiryDate: string;
  supplierName: string;
  supplierContact?: string;
  unit: string;
}

export interface AdjustStockInput {
  medicineId: string;
  type: InventoryTxType;
  quantity: number; // positive delta magnitude
  unitCost?: number;
  notes?: string;
  performedByUserId: string;
  performedByName: string;
}

export interface RecordPharmacySaleInput {
  medicineId: string;
  patientId?: string;
  quantity: number;
  paymentMethod: PaymentMethod;
  soldByUserId: string;
  soldByName: string;
}

export interface CreateNotificationInput {
  targetRole: UserRole | 'ALL';
  type: NotificationRecord['type'];
  title: string;
  message: string;
  appointmentId?: string;
  patientId?: string;
  patientCode?: string;
  patientName?: string;
  patientMobile?: string;
  tokenDisplay?: string;
  appointmentTime?: string;
  bookingSource?: BookingSource;
  sentAt?: string;
  sentByName?: string;
}

export interface ClinicStore {
  readonly driverName: 'mongodb';

  // Users & Auth
  countUsers(): Promise<number>;
  findUserByEmail(email: string): Promise<StoredUser | null>;
  findUserById(id: string): Promise<StoredUser | null>;
  listUsers(role?: UserRole): Promise<UserDTO[]>;
  getPrimaryDoctor(): Promise<UserDTO | null>;
  createUser(input: CreateUserInput): Promise<UserDTO>;
  updateUser(id: string, patch: Partial<Omit<StoredUser, 'id' | 'createdAt'>>): Promise<UserDTO | null>;

  // Clinic Settings
  getSettings(): Promise<ClinicSettingsRecord>;
  updateSettings(patch: Partial<Omit<ClinicSettingsRecord, 'id' | 'updatedAt'>>): Promise<ClinicSettingsRecord>;

  // Patients
  listPatients(search?: string, category?: PatientCategory): Promise<PatientBasic[]>;
  findPatientById(id: string): Promise<PatientBasic | null>;
  findPatientByMobile(mobile: string): Promise<PatientBasic | null>;
  createPatient(input: CreatePatientInput): Promise<PatientBasic>;
  updatePatient(id: string, patch: Partial<Omit<PatientBasic, 'id' | 'patientCode' | 'createdAt'>>): Promise<PatientBasic | null>;
  mergePatientsAtomic(primaryId: string, duplicateId: string): Promise<PatientBasic>;
  deletePatientAtomic(
    id: string,
    actor: { userId: string; userName: string; userRole: UserRole; ipAddress?: string }
  ): Promise<boolean>;

  // Appointments & Queue
  listAppointments(filters?: { date?: string; status?: AppointmentStatus; source?: BookingSource; patientId?: string; search?: string }): Promise<AppointmentRecord[]>;
  findAppointmentById(id: string): Promise<AppointmentRecord | null>;
  getBookedSlots(date: string, doctorId: string): Promise<string[]>;
  createAppointmentAtomic(input: CreateAppointmentInput): Promise<AppointmentRecord>;
  rescheduleAppointmentAtomic(id: string, newDate: string, newTimeSlot: string): Promise<AppointmentRecord>;
  sendPatientToDoctorAtomic(id: string, receptionistId: string, receptionistName: string): Promise<{ appointment: AppointmentRecord; notification: NotificationRecord }>;
  updateAppointmentStatusAtomic(
    id: string,
    newStatus: AppointmentStatus,
    actor: { userId: string; userName: string; role: UserRole | 'WHATSAPP_BOT' }
  ): Promise<AppointmentRecord>;
  getDailyStats(date: string): Promise<DailyStatsSummary>;

  // Consultations & Prescriptions (Doctor-only)
  listConsultationsByPatient(patientId: string): Promise<ConsultationRecord[]>;
  findConsultationByAppointment(appointmentId: string): Promise<ConsultationRecord | null>;
  saveConsultationAtomic(input: SaveConsultationInput): Promise<{
    consultation: ConsultationRecord;
    prescription: PrescriptionRecord | null;
    appointment: AppointmentRecord;
    payment: PaymentRecord | null;
  }>;
  listPrescriptions(filters?: { patientId?: string; search?: string }): Promise<PrescriptionRecord[]>;
  findPrescriptionById(id: string): Promise<PrescriptionRecord | null>;

  // Pharmacy & Inventory (Doctor-only)
  listMedicines(search?: string): Promise<MedicineRecord[]>;
  findMedicineById(id: string): Promise<MedicineRecord | null>;
  createMedicine(input: CreateMedicineInput): Promise<MedicineRecord>;
  updateMedicine(id: string, patch: Partial<Omit<MedicineRecord, 'id' | 'medicineCode' | 'createdAt'>>): Promise<MedicineRecord | null>;
  adjustStockAtomic(input: AdjustStockInput): Promise<{ medicine: MedicineRecord; transaction: InventoryTransactionRecord }>;
  listInventoryTransactions(medicineId?: string): Promise<InventoryTransactionRecord[]>;
  recordPharmacySaleAtomic(input: RecordPharmacySaleInput): Promise<{
    sale: PharmacySaleRecord;
    medicine: MedicineRecord;
    payment: PaymentRecord;
  }>;
  listPharmacySales(fromDate?: string, toDate?: string): Promise<PharmacySaleRecord[]>;

  // Payments & Financials (Doctor-only)
  listPayments(filters?: { fromDate?: string; toDate?: string; category?: PaymentCategory; status?: PaymentStatus }): Promise<PaymentRecord[]>;
  updatePaymentStatus(id: string, status: PaymentStatus, method?: PaymentMethod): Promise<PaymentRecord | null>;

  // WhatsApp Messages
  findWhatsAppMessageByWamid(wamid: string): Promise<WhatsAppMessageRecord | null>;
  createWhatsAppMessage(input: Omit<WhatsAppMessageRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<WhatsAppMessageRecord>;
  updateWhatsAppDeliveryStatus(wamid: string, status: WhatsAppMessageRecord['deliveryStatus'], errorMessage?: string): Promise<void>;
  listWhatsAppMessages(limit?: number): Promise<WhatsAppMessageRecord[]>;
  getRecentWhatsAppConversation(phone: string, limit?: number): Promise<WhatsAppMessageRecord[]>;

  // Notifications
  createNotification(input: CreateNotificationInput): Promise<NotificationRecord>;
  listNotifications(role: UserRole, onlyUnread?: boolean): Promise<NotificationRecord[]>;
  listUnacknowledgedArrivals(): Promise<NotificationRecord[]>;
  acknowledgeNotification(id: string): Promise<NotificationRecord | null>;
  markAllNotificationsRead(role: UserRole): Promise<void>;

  // Audit Logs
  createAuditLog(input: Omit<AuditLogRecord, 'id' | 'createdAt'>): Promise<AuditLogRecord>;
  listAuditLogs(limit?: number): Promise<AuditLogRecord[]>;
}
