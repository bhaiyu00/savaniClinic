export type UserRole = 'DOCTOR' | 'RECEPTIONIST';

export type BookingSource = 'WHATSAPP' | 'WALK_IN' | 'RECEPTIONIST';

export type AppointmentType = 'NEW_CONSULTATION' | 'FOLLOW_UP' | 'EMERGENCY' | 'CHECKUP';

export type AppointmentStatus =
  | 'WAITING'
  | 'CALLED'
  | 'SENT_TO_DOCTOR'
  | 'IN_CONSULTATION'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'NO_SHOW';

export type Gender = 'MALE' | 'FEMALE' | 'OTHER';

export type PatientCategory = 'GENERAL' | 'REGULAR' | 'SENIOR_CITIZEN' | 'PEDIATRIC' | 'PRIORITY';

export type PaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'NET_BANKING';

export type PaymentStatus = 'PAID' | 'PENDING' | 'REFUNDED';

export type PaymentCategory = 'CONSULTATION' | 'PHARMACY';

export type InventoryTxType = 'STOCK_IN' | 'STOCK_OUT' | 'PURCHASE' | 'SALE' | 'ADJUSTMENT' | 'EXPIRED';

export type NotificationType =
  | 'PATIENT_SENT_TO_DOCTOR'
  | 'WHATSAPP_BOOKING'
  | 'WALK_IN_REGISTERED'
  | 'APPOINTMENT_CANCELLED'
  | 'APPOINTMENT_RESCHEDULED'
  | 'DOCTOR_CALLED_PATIENT'
  | 'CONSULTATION_STARTED'
  | 'CONSULTATION_COMPLETED'
  | 'LOW_STOCK'
  | 'EXPIRY_WARNING';

export interface UserDTO {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  specialization?: string;
  qualification?: string;
  registrationNumber?: string;
  phone?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PatientBasic {
  id: string;
  patientCode: string;
  fullName: string;
  mobile: string;
  age: number;
  dateOfBirth?: string;
  gender: Gender;
  address: string;
  category: PatientCategory;
  registrationDate: string;
  lastVisit?: string;
  totalVisits: number;
  createdAt: string;
  updatedAt: string;
}

export interface AppointmentRecord {
  id: string;
  appointmentCode: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientMobile: string;
  doctorId: string;
  doctorName: string;
  date: string; // YYYY-MM-DD
  timeSlot: string; // HH:mm
  tokenNumber: number;
  tokenDisplay: string;
  bookingSource: BookingSource;
  appointmentType: AppointmentType;
  status: AppointmentStatus;
  notes?: string;
  sentToDoctorAt?: string;
  sentByReceptionistId?: string;
  sentByReceptionistName?: string;
  calledAt?: string;
  consultationStartedAt?: string;
  consultationEndedAt?: string;
  arrivedAt?: string;
  createdByUserId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PrescribedMedicine {
  medicineId?: string;
  medicineName: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions?: string;
}

export interface ConsultationRecord {
  id: string;
  appointmentId: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  date: string;
  symptoms: string;
  observations: string;
  diagnosis: string;
  treatmentPlan: string;
  medicines: PrescribedMedicine[];
  followUpDate?: string;
  doctorPrivateNotes: string;
  consultationFee: number;
  status: 'DRAFT' | 'COMPLETED';
  createdAt: string;
  updatedAt: string;
}

export interface PrescriptionRecord {
  id: string;
  prescriptionCode: string;
  consultationId: string;
  appointmentId: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientAge: number;
  patientGender: Gender;
  patientMobile: string;
  doctorId: string;
  doctorName: string;
  doctorQualification?: string;
  doctorRegistrationNumber?: string;
  date: string;
  diagnosis: string;
  medicines: PrescribedMedicine[];
  treatmentPlan: string;
  followUpDate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MedicineRecord {
  id: string;
  medicineCode: string;
  name: string;
  genericName?: string;
  manufacturer: string;
  batchNumber: string;
  purchasePrice: number;
  sellingPrice: number;
  availableStock: number;
  minimumStock: number;
  expiryDate: string; // YYYY-MM-DD
  supplierName: string;
  supplierContact?: string;
  unit: string;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryTransactionRecord {
  id: string;
  medicineId: string;
  medicineName: string;
  batchNumber: string;
  type: InventoryTxType;
  quantity: number;
  previousStock: number;
  newStock: number;
  unitCost: number;
  totalAmount: number;
  referenceId?: string;
  notes?: string;
  performedByUserId: string;
  performedByName: string;
  createdAt: string;
}

export interface PharmacySaleRecord {
  id: string;
  transactionId: string;
  medicineId: string;
  medicineName: string;
  patientId?: string;
  patientName?: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  saleDate: string; // YYYY-MM-DD
  soldByUserId: string;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  receiptNumber: string;
  category: PaymentCategory;
  referenceId: string;
  patientId?: string;
  patientName?: string;
  amount: number;
  method: PaymentMethod;
  status: PaymentStatus;
  date: string; // YYYY-MM-DD
  notes?: string;
  recordedByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface WhatsAppMessageRecord {
  id: string;
  wamid: string;
  fromPhone: string;
  toPhone: string;
  direction: 'INBOUND' | 'OUTBOUND';
  messageText: string;
  deliveryStatus: 'RECEIVED' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';
  patientId?: string;
  appointmentId?: string;
  aiIntent?: string;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationRecord {
  id: string;
  targetRole: UserRole | 'ALL';
  type: NotificationType;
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
  acknowledged: boolean;
  acknowledgedAt?: string;
  read: boolean;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  userId?: string;
  userName?: string;
  userRole?: UserRole | 'SYSTEM' | 'WHATSAPP_BOT';
  action: string;
  entityType: string;
  entityId?: string;
  details: string;
  ipAddress?: string;
  createdAt: string;
}

export interface ClinicSettingsRecord {
  id: string;
  clinicName: string;
  clinicAddress: string;
  clinicPhone: string;
  clinicEmail: string;
  doctorDisplayName: string;
  doctorQualification: string;
  doctorRegistrationNumber: string;
  morningStart: string; // "09:00"
  morningEnd: string; // "13:00"
  eveningStart: string; // "16:30"
  eveningEnd: string; // "20:30"
  workingDays: number[]; // 0=Sun..6=Sat
  slotDurationMinutes: number;
  dailyCapacity: number;
  tokenPrefix: string;
  defaultConsultationFee: number;
  lowStockThresholdDefault: number;
  expiryWarningDays: number;
  whatsappAutoReplyEnabled: boolean;
  whatsappReminderEnabled: boolean;
  updatedAt: string;
}

export interface DailyStatsSummary {
  date: string;
  totalPatients: number;
  todayAppointments: number;
  completedConsultations: number;
  pendingAppointments: number;
  waitingPatients: number;
  sentToDoctorCount: number;
  inConsultationCount: number;
  calledCount: number;
  cancelledAppointments: number;
  noShowAppointments: number;
  whatsappBookingsToday: number;
  walkInBookingsToday: number;
  receptionistBookingsToday: number;
  whatsappSharePercent: number;
}
