import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AppointmentRecord,
  AppointmentStatus,
  AuditLogRecord,
  BookingSource,
  ClinicSettingsRecord,
  ConsultationRecord,
  DailyStatsSummary,
  InventoryTransactionRecord,
  MedicineRecord,
  NotificationRecord,
  PatientBasic,
  PatientCategory,
  PaymentCategory,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  PharmacySaleRecord,
  PrescriptionRecord,
  UserDTO,
  UserRole,
  WhatsAppMessageRecord,
} from '../../shared/types.js';
import { generateId } from '../utils/crypto.js';
import type {
  AdjustStockInput,
  ClinicStore,
  CreateAppointmentInput,
  CreateMedicineInput,
  CreateNotificationInput,
  CreatePatientInput,
  CreateUserInput,
  RecordPharmacySaleInput,
  SaveConsultationInput,
  StoredUser,
} from './types.js';

function nowIso(): string {
  return new Date().toISOString();
}

function todayDateStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function stripPassword(user: StoredUser): UserDTO {
  const { passwordHash: _ignored, ...rest } = user;
  return rest;
}

export class SqliteClinicStore implements ClinicStore {
  public readonly driverName = 'sqlite' as const;
  private db: DatabaseSync;

  constructor(dbFilePath: string) {
    const dir = path.dirname(dbFilePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    this.db = new DatabaseSync(dbFilePath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        specialization TEXT,
        qualification TEXT,
        registration_number TEXT,
        phone TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS clinic_settings (
        id TEXT PRIMARY KEY,
        clinic_name TEXT NOT NULL,
        clinic_address TEXT NOT NULL,
        clinic_phone TEXT NOT NULL,
        clinic_email TEXT NOT NULL,
        doctor_display_name TEXT NOT NULL,
        doctor_qualification TEXT NOT NULL,
        doctor_registration_number TEXT NOT NULL,
        morning_start TEXT NOT NULL,
        morning_end TEXT NOT NULL,
        evening_start TEXT NOT NULL,
        evening_end TEXT NOT NULL,
        working_days_json TEXT NOT NULL,
        slot_duration_minutes INTEGER NOT NULL,
        daily_capacity INTEGER NOT NULL,
        token_prefix TEXT NOT NULL,
        default_consultation_fee REAL NOT NULL,
        low_stock_threshold_default INTEGER NOT NULL,
        expiry_warning_days INTEGER NOT NULL,
        whatsapp_auto_reply_enabled INTEGER NOT NULL DEFAULT 1,
        whatsapp_reminder_enabled INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS patients (
        id TEXT PRIMARY KEY,
        patient_code TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL,
        mobile TEXT NOT NULL UNIQUE,
        age INTEGER NOT NULL,
        date_of_birth TEXT,
        gender TEXT NOT NULL,
        address TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'GENERAL',
        registration_date TEXT NOT NULL,
        last_visit TEXT,
        total_visits INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_patients_name ON patients(full_name);

      CREATE TABLE IF NOT EXISTS queues (
        date TEXT PRIMARY KEY,
        last_token_number INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS appointments (
        id TEXT PRIMARY KEY,
        appointment_code TEXT NOT NULL UNIQUE,
        patient_id TEXT NOT NULL,
        patient_code TEXT NOT NULL,
        patient_name TEXT NOT NULL,
        patient_mobile TEXT NOT NULL,
        doctor_id TEXT NOT NULL,
        doctor_name TEXT NOT NULL,
        date TEXT NOT NULL,
        time_slot TEXT NOT NULL,
        token_number INTEGER NOT NULL,
        token_display TEXT NOT NULL,
        booking_source TEXT NOT NULL,
        appointment_type TEXT NOT NULL,
        status TEXT NOT NULL,
        notes TEXT,
        sent_to_doctor_at TEXT,
        sent_by_receptionist_id TEXT,
        sent_by_receptionist_name TEXT,
        called_at TEXT,
        consultation_started_at TEXT,
        consultation_ended_at TEXT,
        arrived_at TEXT,
        created_by_user_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(date, token_number)
      );
      CREATE INDEX IF NOT EXISTS idx_appointments_date_status ON appointments(date, status);
      CREATE INDEX IF NOT EXISTS idx_appointments_patient ON appointments(patient_id);

      CREATE TABLE IF NOT EXISTS consultations (
        id TEXT PRIMARY KEY,
        appointment_id TEXT NOT NULL UNIQUE,
        patient_id TEXT NOT NULL,
        patient_code TEXT NOT NULL,
        patient_name TEXT NOT NULL,
        doctor_id TEXT NOT NULL,
        doctor_name TEXT NOT NULL,
        date TEXT NOT NULL,
        symptoms TEXT NOT NULL DEFAULT '',
        observations TEXT NOT NULL DEFAULT '',
        diagnosis TEXT NOT NULL DEFAULT '',
        treatment_plan TEXT NOT NULL DEFAULT '',
        medicines_json TEXT NOT NULL DEFAULT '[]',
        follow_up_date TEXT,
        doctor_private_notes TEXT NOT NULL DEFAULT '',
        consultation_fee REAL NOT NULL DEFAULT 0,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_consultations_patient ON consultations(patient_id);

      CREATE TABLE IF NOT EXISTS prescriptions (
        id TEXT PRIMARY KEY,
        prescription_code TEXT NOT NULL UNIQUE,
        consultation_id TEXT NOT NULL UNIQUE,
        appointment_id TEXT NOT NULL,
        patient_id TEXT NOT NULL,
        patient_code TEXT NOT NULL,
        patient_name TEXT NOT NULL,
        patient_age INTEGER NOT NULL,
        patient_gender TEXT NOT NULL,
        patient_mobile TEXT NOT NULL,
        doctor_id TEXT NOT NULL,
        doctor_name TEXT NOT NULL,
        doctor_qualification TEXT,
        doctor_registration_number TEXT,
        date TEXT NOT NULL,
        diagnosis TEXT NOT NULL,
        medicines_json TEXT NOT NULL DEFAULT '[]',
        treatment_plan TEXT NOT NULL DEFAULT '',
        follow_up_date TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_prescriptions_patient ON prescriptions(patient_id);

      CREATE TABLE IF NOT EXISTS medicines (
        id TEXT PRIMARY KEY,
        medicine_code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        generic_name TEXT,
        manufacturer TEXT NOT NULL,
        batch_number TEXT NOT NULL,
        purchase_price REAL NOT NULL,
        selling_price REAL NOT NULL,
        available_stock INTEGER NOT NULL,
        minimum_stock INTEGER NOT NULL,
        expiry_date TEXT NOT NULL,
        supplier_name TEXT NOT NULL,
        supplier_contact TEXT,
        unit TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_medicines_name ON medicines(name);

      CREATE TABLE IF NOT EXISTS inventory_transactions (
        id TEXT PRIMARY KEY,
        medicine_id TEXT NOT NULL,
        medicine_name TEXT NOT NULL,
        batch_number TEXT NOT NULL,
        type TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        previous_stock INTEGER NOT NULL,
        new_stock INTEGER NOT NULL,
        unit_cost REAL NOT NULL,
        total_amount REAL NOT NULL,
        reference_id TEXT,
        notes TEXT,
        performed_by_user_id TEXT NOT NULL,
        performed_by_name TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_inv_tx_med ON inventory_transactions(medicine_id);

      CREATE TABLE IF NOT EXISTS pharmacy_sales (
        id TEXT PRIMARY KEY,
        transaction_id TEXT NOT NULL UNIQUE,
        medicine_id TEXT NOT NULL,
        medicine_name TEXT NOT NULL,
        patient_id TEXT,
        patient_name TEXT,
        quantity INTEGER NOT NULL,
        unit_price REAL NOT NULL,
        total_amount REAL NOT NULL,
        payment_method TEXT NOT NULL,
        sale_date TEXT NOT NULL,
        sold_by_user_id TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sales_date ON pharmacy_sales(sale_date);

      CREATE TABLE IF NOT EXISTS payments (
        id TEXT PRIMARY KEY,
        receipt_number TEXT NOT NULL UNIQUE,
        category TEXT NOT NULL,
        reference_id TEXT NOT NULL,
        patient_id TEXT,
        patient_name TEXT,
        amount REAL NOT NULL,
        method TEXT NOT NULL,
        status TEXT NOT NULL,
        date TEXT NOT NULL,
        notes TEXT,
        recorded_by_user_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(date);

      CREATE TABLE IF NOT EXISTS whatsapp_messages (
        id TEXT PRIMARY KEY,
        wamid TEXT NOT NULL UNIQUE,
        from_phone TEXT NOT NULL,
        to_phone TEXT NOT NULL,
        direction TEXT NOT NULL,
        message_text TEXT NOT NULL,
        delivery_status TEXT NOT NULL,
        patient_id TEXT,
        appointment_id TEXT,
        ai_intent TEXT,
        error_message TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_wa_phone ON whatsapp_messages(from_phone);

      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        target_role TEXT NOT NULL,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        appointment_id TEXT,
        patient_id TEXT,
        patient_code TEXT,
        patient_name TEXT,
        patient_mobile TEXT,
        token_display TEXT,
        appointment_time TEXT,
        booking_source TEXT,
        sent_at TEXT,
        sent_by_name TEXT,
        acknowledged INTEGER NOT NULL DEFAULT 0,
        acknowledged_at TEXT,
        read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_notif_role_ack ON notifications(target_role, acknowledged, read);

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        user_name TEXT,
        user_role TEXT,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT,
        details TEXT NOT NULL,
        ip_address TEXT,
        created_at TEXT NOT NULL
      );
    `);

    const settingsRow = this.db.prepare('SELECT id FROM clinic_settings WHERE id = ?').get('SAVANI_CLINIC_SETTINGS');
    if (!settingsRow) {
      this.db
        .prepare(
          `INSERT INTO clinic_settings (
            id, clinic_name, clinic_address, clinic_phone, clinic_email,
            doctor_display_name, doctor_qualification, doctor_registration_number,
            morning_start, morning_end, evening_start, evening_end,
            working_days_json, slot_duration_minutes, daily_capacity, token_prefix,
            default_consultation_fee, low_stock_threshold_default, expiry_warning_days,
            whatsapp_auto_reply_enabled, whatsapp_reminder_enabled, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          'SAVANI_CLINIC_SETTINGS',
          'Savani Clinic',
          '204 Health Arcade, CG Road, Ahmedabad 380009',
          '+91 98250 11223',
          'care@savaniclinic.com',
          'Dr. Savani',
          'MBBS, MD (General Medicine)',
          'G-24819',
          '09:00',
          '13:00',
          '16:30',
          '20:30',
          JSON.stringify([1, 2, 3, 4, 5, 6]),
          15,
          60,
          'SC',
          500,
          15,
          60,
          1,
          1,
          nowIso()
        );
    }
  }

  private runInTx<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // ignore rollback failure
      }
      throw err;
    }
  }

  private mapUser(row: Record<string, unknown>): StoredUser {
    return {
      id: String(row.id),
      name: String(row.name),
      email: String(row.email),
      passwordHash: String(row.password_hash),
      role: row.role as UserRole,
      active: Boolean(row.active),
      specialization: row.specialization ? String(row.specialization) : undefined,
      qualification: row.qualification ? String(row.qualification) : undefined,
      registrationNumber: row.registration_number ? String(row.registration_number) : undefined,
      phone: row.phone ? String(row.phone) : undefined,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapPatient(row: Record<string, unknown>): PatientBasic {
    return {
      id: String(row.id),
      patientCode: String(row.patient_code),
      fullName: String(row.full_name),
      mobile: String(row.mobile),
      age: Number(row.age),
      dateOfBirth: row.date_of_birth ? String(row.date_of_birth) : undefined,
      gender: row.gender as PatientBasic['gender'],
      address: String(row.address ?? ''),
      category: row.category as PatientCategory,
      registrationDate: String(row.registration_date),
      lastVisit: row.last_visit ? String(row.last_visit) : undefined,
      totalVisits: Number(row.total_visits),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapAppointment(row: Record<string, unknown>): AppointmentRecord {
    return {
      id: String(row.id),
      appointmentCode: String(row.appointment_code),
      patientId: String(row.patient_id),
      patientCode: String(row.patient_code),
      patientName: String(row.patient_name),
      patientMobile: String(row.patient_mobile),
      doctorId: String(row.doctor_id),
      doctorName: String(row.doctor_name),
      date: String(row.date),
      timeSlot: String(row.time_slot),
      tokenNumber: Number(row.token_number),
      tokenDisplay: String(row.token_display),
      bookingSource: row.booking_source as BookingSource,
      appointmentType: row.appointment_type as AppointmentRecord['appointmentType'],
      status: row.status as AppointmentStatus,
      notes: row.notes ? String(row.notes) : undefined,
      sentToDoctorAt: row.sent_to_doctor_at ? String(row.sent_to_doctor_at) : undefined,
      sentByReceptionistId: row.sent_by_receptionist_id ? String(row.sent_by_receptionist_id) : undefined,
      sentByReceptionistName: row.sent_by_receptionist_name ? String(row.sent_by_receptionist_name) : undefined,
      calledAt: row.called_at ? String(row.called_at) : undefined,
      consultationStartedAt: row.consultation_started_at ? String(row.consultation_started_at) : undefined,
      consultationEndedAt: row.consultation_ended_at ? String(row.consultation_ended_at) : undefined,
      arrivedAt: row.arrived_at ? String(row.arrived_at) : undefined,
      createdByUserId: row.created_by_user_id ? String(row.created_by_user_id) : undefined,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapConsultation(row: Record<string, unknown>): ConsultationRecord {
    return {
      id: String(row.id),
      appointmentId: String(row.appointment_id),
      patientId: String(row.patient_id),
      patientCode: String(row.patient_code),
      patientName: String(row.patient_name),
      doctorId: String(row.doctor_id),
      doctorName: String(row.doctor_name),
      date: String(row.date),
      symptoms: String(row.symptoms ?? ''),
      observations: String(row.observations ?? ''),
      diagnosis: String(row.diagnosis ?? ''),
      treatmentPlan: String(row.treatment_plan ?? ''),
      medicines: JSON.parse(String(row.medicines_json || '[]')),
      followUpDate: row.follow_up_date ? String(row.follow_up_date) : undefined,
      doctorPrivateNotes: String(row.doctor_private_notes ?? ''),
      consultationFee: Number(row.consultation_fee),
      status: row.status as ConsultationRecord['status'],
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapPrescription(row: Record<string, unknown>): PrescriptionRecord {
    return {
      id: String(row.id),
      prescriptionCode: String(row.prescription_code),
      consultationId: String(row.consultation_id),
      appointmentId: String(row.appointment_id),
      patientId: String(row.patient_id),
      patientCode: String(row.patient_code),
      patientName: String(row.patient_name),
      patientAge: Number(row.patient_age),
      patientGender: row.patient_gender as PrescriptionRecord['patientGender'],
      patientMobile: String(row.patient_mobile),
      doctorId: String(row.doctor_id),
      doctorName: String(row.doctor_name),
      doctorQualification: row.doctor_qualification ? String(row.doctor_qualification) : undefined,
      doctorRegistrationNumber: row.doctor_registration_number ? String(row.doctor_registration_number) : undefined,
      date: String(row.date),
      diagnosis: String(row.diagnosis),
      medicines: JSON.parse(String(row.medicines_json || '[]')),
      treatmentPlan: String(row.treatment_plan ?? ''),
      followUpDate: row.follow_up_date ? String(row.follow_up_date) : undefined,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapMedicine(row: Record<string, unknown>): MedicineRecord {
    return {
      id: String(row.id),
      medicineCode: String(row.medicine_code),
      name: String(row.name),
      genericName: row.generic_name ? String(row.generic_name) : undefined,
      manufacturer: String(row.manufacturer),
      batchNumber: String(row.batch_number),
      purchasePrice: Number(row.purchase_price),
      sellingPrice: Number(row.selling_price),
      availableStock: Number(row.available_stock),
      minimumStock: Number(row.minimum_stock),
      expiryDate: String(row.expiry_date),
      supplierName: String(row.supplier_name),
      supplierContact: row.supplier_contact ? String(row.supplier_contact) : undefined,
      unit: String(row.unit),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapNotification(row: Record<string, unknown>): NotificationRecord {
    return {
      id: String(row.id),
      targetRole: row.target_role as NotificationRecord['targetRole'],
      type: row.type as NotificationRecord['type'],
      title: String(row.title),
      message: String(row.message),
      appointmentId: row.appointment_id ? String(row.appointment_id) : undefined,
      patientId: row.patient_id ? String(row.patient_id) : undefined,
      patientCode: row.patient_code ? String(row.patient_code) : undefined,
      patientName: row.patient_name ? String(row.patient_name) : undefined,
      patientMobile: row.patient_mobile ? String(row.patient_mobile) : undefined,
      tokenDisplay: row.token_display ? String(row.token_display) : undefined,
      appointmentTime: row.appointment_time ? String(row.appointment_time) : undefined,
      bookingSource: row.booking_source ? (row.booking_source as BookingSource) : undefined,
      sentAt: row.sent_at ? String(row.sent_at) : undefined,
      sentByName: row.sent_by_name ? String(row.sent_by_name) : undefined,
      acknowledged: Boolean(row.acknowledged),
      acknowledgedAt: row.acknowledged_at ? String(row.acknowledged_at) : undefined,
      read: Boolean(row.read),
      createdAt: String(row.created_at),
    };
  }

  async countUsers(): Promise<number> {
    const row = this.db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
    return Number(row.cnt);
  }

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const row = this.db.prepare('SELECT * FROM users WHERE lower(email) = lower(?)').get(email.trim()) as Record<string, unknown> | undefined;
    return row ? this.mapUser(row) : null;
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? this.mapUser(row) : null;
  }

  async listUsers(role?: UserRole): Promise<UserDTO[]> {
    const rows = role
      ? (this.db.prepare('SELECT * FROM users WHERE role = ? ORDER BY created_at DESC').all(role) as Record<string, unknown>[])
      : (this.db.prepare('SELECT * FROM users ORDER BY created_at DESC').all() as Record<string, unknown>[]);
    return rows.map((r) => stripPassword(this.mapUser(r)));
  }

  async getPrimaryDoctor(): Promise<UserDTO | null> {
    const row = this.db.prepare("SELECT * FROM users WHERE role = 'DOCTOR' AND active = 1 ORDER BY created_at ASC LIMIT 1").get() as
      | Record<string, unknown>
      | undefined;
    return row ? stripPassword(this.mapUser(row)) : null;
  }

  async createUser(input: CreateUserInput): Promise<UserDTO> {
    const id = generateId('usr');
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO users (id, name, email, password_hash, role, active, specialization, qualification, registration_number, phone, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.name.trim(),
        input.email.trim().toLowerCase(),
        input.passwordHash,
        input.role,
        input.active === false ? 0 : 1,
        input.specialization ?? null,
        input.qualification ?? null,
        input.registrationNumber ?? null,
        input.phone ?? null,
        ts,
        ts
      );
    const created = await this.findUserById(id);
    if (!created) throw new Error('Failed to create user');
    return stripPassword(created);
  }

  async updateUser(id: string, patch: Partial<Omit<StoredUser, 'id' | 'createdAt'>>): Promise<UserDTO | null> {
    const existing = await this.findUserById(id);
    if (!existing) return null;
    const ts = nowIso();
    this.db
      .prepare(
        `UPDATE users SET
          name = ?, email = ?, password_hash = ?, role = ?, active = ?,
          specialization = ?, qualification = ?, registration_number = ?, phone = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        patch.name ?? existing.name,
        (patch.email ?? existing.email).toLowerCase(),
        patch.passwordHash ?? existing.passwordHash,
        patch.role ?? existing.role,
        patch.active === undefined ? (existing.active ? 1 : 0) : patch.active ? 1 : 0,
        patch.specialization ?? existing.specialization ?? null,
        patch.qualification ?? existing.qualification ?? null,
        patch.registrationNumber ?? existing.registrationNumber ?? null,
        patch.phone ?? existing.phone ?? null,
        ts,
        id
      );
    const updated = await this.findUserById(id);
    return updated ? stripPassword(updated) : null;
  }

  async getSettings(): Promise<ClinicSettingsRecord> {
    const row = this.db.prepare('SELECT * FROM clinic_settings WHERE id = ?').get('SAVANI_CLINIC_SETTINGS') as Record<string, unknown>;
    return {
      id: String(row.id),
      clinicName: String(row.clinic_name),
      clinicAddress: String(row.clinic_address),
      clinicPhone: String(row.clinic_phone),
      clinicEmail: String(row.clinic_email),
      doctorDisplayName: String(row.doctor_display_name),
      doctorQualification: String(row.doctor_qualification),
      doctorRegistrationNumber: String(row.doctor_registration_number),
      morningStart: String(row.morning_start),
      morningEnd: String(row.morning_end),
      eveningStart: String(row.evening_start),
      eveningEnd: String(row.evening_end),
      workingDays: JSON.parse(String(row.working_days_json)),
      slotDurationMinutes: Number(row.slot_duration_minutes),
      dailyCapacity: Number(row.daily_capacity),
      tokenPrefix: String(row.token_prefix),
      defaultConsultationFee: Number(row.default_consultation_fee),
      lowStockThresholdDefault: Number(row.low_stock_threshold_default),
      expiryWarningDays: Number(row.expiry_warning_days),
      whatsappAutoReplyEnabled: Boolean(row.whatsapp_auto_reply_enabled),
      whatsappReminderEnabled: Boolean(row.whatsapp_reminder_enabled),
      updatedAt: String(row.updated_at),
    };
  }

  async updateSettings(patch: Partial<Omit<ClinicSettingsRecord, 'id' | 'updatedAt'>>): Promise<ClinicSettingsRecord> {
    const current = await this.getSettings();
    const ts = nowIso();
    this.db
      .prepare(
        `UPDATE clinic_settings SET
          clinic_name = ?, clinic_address = ?, clinic_phone = ?, clinic_email = ?,
          doctor_display_name = ?, doctor_qualification = ?, doctor_registration_number = ?,
          morning_start = ?, morning_end = ?, evening_start = ?, evening_end = ?,
          working_days_json = ?, slot_duration_minutes = ?, daily_capacity = ?, token_prefix = ?,
          default_consultation_fee = ?, low_stock_threshold_default = ?, expiry_warning_days = ?,
          whatsapp_auto_reply_enabled = ?, whatsapp_reminder_enabled = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        patch.clinicName ?? current.clinicName,
        patch.clinicAddress ?? current.clinicAddress,
        patch.clinicPhone ?? current.clinicPhone,
        patch.clinicEmail ?? current.clinicEmail,
        patch.doctorDisplayName ?? current.doctorDisplayName,
        patch.doctorQualification ?? current.doctorQualification,
        patch.doctorRegistrationNumber ?? current.doctorRegistrationNumber,
        patch.morningStart ?? current.morningStart,
        patch.morningEnd ?? current.morningEnd,
        patch.eveningStart ?? current.eveningStart,
        patch.eveningEnd ?? current.eveningEnd,
        JSON.stringify(patch.workingDays ?? current.workingDays),
        patch.slotDurationMinutes ?? current.slotDurationMinutes,
        patch.dailyCapacity ?? current.dailyCapacity,
        patch.tokenPrefix ?? current.tokenPrefix,
        patch.defaultConsultationFee ?? current.defaultConsultationFee,
        patch.lowStockThresholdDefault ?? current.lowStockThresholdDefault,
        patch.expiryWarningDays ?? current.expiryWarningDays,
        patch.whatsappAutoReplyEnabled === undefined ? (current.whatsappAutoReplyEnabled ? 1 : 0) : patch.whatsappAutoReplyEnabled ? 1 : 0,
        patch.whatsappReminderEnabled === undefined ? (current.whatsappReminderEnabled ? 1 : 0) : patch.whatsappReminderEnabled ? 1 : 0,
        ts,
        'SAVANI_CLINIC_SETTINGS'
      );
    return this.getSettings();
  }

  async listPatients(search?: string, category?: PatientCategory): Promise<PatientBasic[]> {
    let sql = 'SELECT * FROM patients WHERE 1=1';
    const params: (string | number)[] = [];
    if (category) {
      sql += ' AND category = ?';
      params.push(category);
    }
    if (search && search.trim()) {
      const q = `%${search.trim()}%`;
      sql += ' AND (full_name LIKE ? OR mobile LIKE ? OR patient_code LIKE ?)';
      params.push(q, q, q);
    }
    sql += ' ORDER BY created_at DESC';
    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
    return rows.map((r) => this.mapPatient(r));
  }

  async findPatientById(id: string): Promise<PatientBasic | null> {
    const row = this.db.prepare('SELECT * FROM patients WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? this.mapPatient(row) : null;
  }

  async findPatientByMobile(mobile: string): Promise<PatientBasic | null> {
    const normalized = mobile.replace(/[\s\-()]/g, '');
    let row = this.db
      .prepare("SELECT * FROM patients WHERE replace(replace(replace(replace(mobile, ' ', ''), '-', ''), '(', ''), ')', '') = ?")
      .get(normalized) as Record<string, unknown> | undefined;
    if (!row) {
      const digits = normalized.replace(/\D/g, '');
      if (digits.length >= 10) {
        const suffix = digits.slice(-10);
        const candidates = this.db.prepare('SELECT * FROM patients WHERE mobile LIKE ?').all(`%${suffix.slice(-4)}`) as Record<
          string,
          unknown
        >[];
        row = candidates.find((c) => String(c.mobile || '').replace(/\D/g, '').slice(-10) === suffix);
      }
    }
    return row ? this.mapPatient(row) : null;
  }

  async createPatient(input: CreatePatientInput): Promise<PatientBasic> {
    const normalizedMobile = input.mobile.trim();
    return this.runInTx(() => {
      const existing = this.db
        .prepare("SELECT id FROM patients WHERE replace(mobile, ' ', '') = ?")
        .get(normalizedMobile.replace(/\s+/g, ''));
      if (existing) {
        throw new Error('A patient with this mobile number already exists');
      }
      const countRow = this.db.prepare('SELECT COUNT(*) AS cnt FROM patients').get() as { cnt: number };
      let seq = Number(countRow.cnt) + 1;
      let patientCode = `SC-P-${String(seq).padStart(4, '0')}`;
      while (this.db.prepare('SELECT id FROM patients WHERE patient_code = ?').get(patientCode)) {
        seq += 1;
        patientCode = `SC-P-${String(seq).padStart(4, '0')}`;
      }
      const id = generateId('pat');
      const ts = nowIso();
      this.db
        .prepare(
          `INSERT INTO patients (
            id, patient_code, full_name, mobile, age, date_of_birth, gender, address,
            category, registration_date, last_visit, total_visits, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          patientCode,
          input.fullName.trim(),
          normalizedMobile,
          input.age,
          input.dateOfBirth ?? null,
          input.gender,
          input.address.trim(),
          input.category ?? 'GENERAL',
          todayDateStr(),
          null,
          0,
          ts,
          ts
        );
      const created = this.db.prepare('SELECT * FROM patients WHERE id = ?').get(id) as Record<string, unknown>;
      return this.mapPatient(created);
    });
  }

  async updatePatient(id: string, patch: Partial<Omit<PatientBasic, 'id' | 'patientCode' | 'createdAt'>>): Promise<PatientBasic | null> {
    const existing = await this.findPatientById(id);
    if (!existing) return null;
    const ts = nowIso();
    this.db
      .prepare(
        `UPDATE patients SET
          full_name = ?, mobile = ?, age = ?, date_of_birth = ?, gender = ?,
          address = ?, category = ?, last_visit = ?, total_visits = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        patch.fullName ?? existing.fullName,
        patch.mobile ?? existing.mobile,
        patch.age ?? existing.age,
        patch.dateOfBirth ?? existing.dateOfBirth ?? null,
        patch.gender ?? existing.gender,
        patch.address ?? existing.address,
        patch.category ?? existing.category,
        patch.lastVisit ?? existing.lastVisit ?? null,
        patch.totalVisits ?? existing.totalVisits,
        ts,
        id
      );
    return this.findPatientById(id);
  }

  async mergePatientsAtomic(primaryId: string, duplicateId: string): Promise<PatientBasic> {
    if (primaryId === duplicateId) {
      throw new Error('Cannot merge a patient with themselves');
    }
    return this.runInTx(() => {
      const primaryRow = this.db.prepare('SELECT * FROM patients WHERE id = ?').get(primaryId) as Record<string, unknown> | undefined;
      const dupRow = this.db.prepare('SELECT * FROM patients WHERE id = ?').get(duplicateId) as Record<string, unknown> | undefined;
      if (!primaryRow || !dupRow) {
        throw new Error('Patient record not found');
      }
      const primary = this.mapPatient(primaryRow);
      const dup = this.mapPatient(dupRow);
      const ts = nowIso();

      this.db
        .prepare('UPDATE appointments SET patient_id = ?, patient_code = ?, patient_name = ?, patient_mobile = ?, updated_at = ? WHERE patient_id = ?')
        .run(primary.id, primary.patientCode, primary.fullName, primary.mobile, ts, dup.id);
      this.db
        .prepare('UPDATE consultations SET patient_id = ?, patient_code = ?, patient_name = ?, updated_at = ? WHERE patient_id = ?')
        .run(primary.id, primary.patientCode, primary.fullName, ts, dup.id);
      this.db
        .prepare('UPDATE prescriptions SET patient_id = ?, patient_code = ?, patient_name = ?, updated_at = ? WHERE patient_id = ?')
        .run(primary.id, primary.patientCode, primary.fullName, ts, dup.id);
      this.db
        .prepare('UPDATE pharmacy_sales SET patient_id = ?, patient_name = ? WHERE patient_id = ?')
        .run(primary.id, primary.fullName, dup.id);
      this.db
        .prepare('UPDATE payments SET patient_id = ?, patient_name = ?, updated_at = ? WHERE patient_id = ?')
        .run(primary.id, primary.fullName, ts, dup.id);
      this.db.prepare('UPDATE whatsapp_messages SET patient_id = ? WHERE patient_id = ?').run(primary.id, dup.id);
      this.db.prepare('UPDATE notifications SET patient_id = ?, patient_code = ? WHERE patient_id = ?').run(primary.id, primary.patientCode, dup.id);

      const mergedVisits = primary.totalVisits + dup.totalVisits;
      const mergedLastVisit =
        primary.lastVisit && dup.lastVisit
          ? primary.lastVisit > dup.lastVisit
            ? primary.lastVisit
            : dup.lastVisit
          : primary.lastVisit || dup.lastVisit || null;

      this.db
        .prepare('UPDATE patients SET total_visits = ?, last_visit = ?, updated_at = ? WHERE id = ?')
        .run(mergedVisits, mergedLastVisit, ts, primary.id);
      this.db.prepare('DELETE FROM patients WHERE id = ?').run(dup.id);

      const updated = this.db.prepare('SELECT * FROM patients WHERE id = ?').get(primary.id) as Record<string, unknown>;
      return this.mapPatient(updated);
    });
  }

  async listAppointments(filters?: {
    date?: string;
    status?: AppointmentStatus;
    source?: BookingSource;
    patientId?: string;
    search?: string;
  }): Promise<AppointmentRecord[]> {
    let sql = 'SELECT * FROM appointments WHERE 1=1';
    const params: string[] = [];
    if (filters?.date) {
      sql += ' AND date = ?';
      params.push(filters.date);
    }
    if (filters?.status) {
      sql += ' AND status = ?';
      params.push(filters.status);
    }
    if (filters?.source) {
      sql += ' AND booking_source = ?';
      params.push(filters.source);
    }
    if (filters?.patientId) {
      sql += ' AND patient_id = ?';
      params.push(filters.patientId);
    }
    if (filters?.search && filters.search.trim()) {
      const q = `%${filters.search.trim()}%`;
      sql += ' AND (patient_name LIKE ? OR patient_mobile LIKE ? OR patient_code LIKE ? OR token_display LIKE ? OR appointment_code LIKE ?)';
      params.push(q, q, q, q, q);
    }
    sql += ' ORDER BY date DESC, token_number ASC';
    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
    return rows.map((r) => this.mapAppointment(r));
  }

  async findAppointmentById(id: string): Promise<AppointmentRecord | null> {
    const row = this.db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? this.mapAppointment(row) : null;
  }

  async getBookedSlots(date: string, doctorId: string): Promise<string[]> {
    const rows = this.db
      .prepare("SELECT time_slot FROM appointments WHERE date = ? AND doctor_id = ? AND status NOT IN ('CANCELLED', 'NO_SHOW')")
      .all(date, doctorId) as { time_slot: string }[];
    return rows.map((r) => r.time_slot);
  }

  async createAppointmentAtomic(input: CreateAppointmentInput): Promise<AppointmentRecord> {
    const settings = await this.getSettings();
    return this.runInTx(() => {
      const patRow = this.db.prepare('SELECT * FROM patients WHERE id = ?').get(input.patientId) as Record<string, unknown> | undefined;
      if (!patRow) throw new Error('Patient not found');
      const docRow = this.db.prepare('SELECT * FROM users WHERE id = ?').get(input.doctorId) as Record<string, unknown> | undefined;
      if (!docRow) throw new Error('Doctor account not found');

      // Conflict check (prevent double booking same doctor & slot)
      const activeCountRow = this.db
        .prepare("SELECT COUNT(*) AS cnt FROM appointments WHERE date = ? AND status NOT IN ('CANCELLED', 'NO_SHOW')")
        .get(input.date) as { cnt: number };
      if (Number(activeCountRow.cnt) >= settings.dailyCapacity) {
        throw new Error('Daily appointment capacity reached for this date');
      }

      const slotConflict = this.db
        .prepare(
          "SELECT id FROM appointments WHERE doctor_id = ? AND date = ? AND time_slot = ? AND status NOT IN ('CANCELLED', 'NO_SHOW')"
        )
        .get(input.doctorId, input.date, input.timeSlot);
      if (slotConflict) {
        throw new Error(`Time slot ${input.timeSlot} on ${input.date} is already booked`);
      }

      const ts = nowIso();
      // Atomic token counter per clinic date
      const qRow = this.db.prepare('SELECT last_token_number FROM queues WHERE date = ?').get(input.date) as
        | { last_token_number: number }
        | undefined;
      const nextToken = (qRow ? Number(qRow.last_token_number) : 0) + 1;
      if (qRow) {
        this.db.prepare('UPDATE queues SET last_token_number = ?, updated_at = ? WHERE date = ?').run(nextToken, ts, input.date);
      } else {
        this.db.prepare('INSERT INTO queues (date, last_token_number, updated_at) VALUES (?, ?, ?)').run(input.date, nextToken, ts);
      }

      const tokenDisplay = `${settings.tokenPrefix}-${String(nextToken).padStart(2, '0')}`;
      const id = generateId('apt');
      const appointmentCode = `APT-${input.date.replace(/-/g, '')}-${String(nextToken).padStart(3, '0')}`;

      this.db
        .prepare(
          `INSERT INTO appointments (
            id, appointment_code, patient_id, patient_code, patient_name, patient_mobile,
            doctor_id, doctor_name, date, time_slot, token_number, token_display,
            booking_source, appointment_type, status, notes, created_by_user_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          appointmentCode,
          String(patRow.id),
          String(patRow.patient_code),
          String(patRow.full_name),
          String(patRow.mobile),
          String(docRow.id),
          String(docRow.name),
          input.date,
          input.timeSlot,
          nextToken,
          tokenDisplay,
          input.bookingSource,
          input.appointmentType,
          'WAITING',
          input.notes ?? null,
          input.createdByUserId ?? null,
          ts,
          ts
        );

      const created = this.db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Record<string, unknown>;
      return this.mapAppointment(created);
    });
  }

  async rescheduleAppointmentAtomic(id: string, newDate: string, newTimeSlot: string): Promise<AppointmentRecord> {
    const settings = await this.getSettings();
    return this.runInTx(() => {
      const row = this.db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Record<string, unknown> | undefined;
      if (!row) throw new Error('Appointment not found');
      const current = this.mapAppointment(row);
      if (current.status === 'COMPLETED' || current.status === 'CANCELLED') {
        throw new Error(`Cannot reschedule a ${current.status.toLowerCase()} appointment`);
      }

      const conflict = this.db
        .prepare(
          "SELECT id FROM appointments WHERE doctor_id = ? AND date = ? AND time_slot = ? AND id != ? AND status NOT IN ('CANCELLED', 'NO_SHOW')"
        )
        .get(current.doctorId, newDate, newTimeSlot, id);
      if (conflict) {
        throw new Error(`Time slot ${newTimeSlot} on ${newDate} is already booked`);
      }

      const ts = nowIso();
      let tokenNumber = current.tokenNumber;
      let tokenDisplay = current.tokenDisplay;

      if (newDate !== current.date) {
        const qRow = this.db.prepare('SELECT last_token_number FROM queues WHERE date = ?').get(newDate) as
          | { last_token_number: number }
          | undefined;
        tokenNumber = (qRow ? Number(qRow.last_token_number) : 0) + 1;
        if (qRow) {
          this.db.prepare('UPDATE queues SET last_token_number = ?, updated_at = ? WHERE date = ?').run(tokenNumber, ts, newDate);
        } else {
          this.db.prepare('INSERT INTO queues (date, last_token_number, updated_at) VALUES (?, ?, ?)').run(newDate, tokenNumber, ts);
        }
        tokenDisplay = `${settings.tokenPrefix}-${String(tokenNumber).padStart(2, '0')}`;
      }

      this.db
        .prepare(
          `UPDATE appointments SET date = ?, time_slot = ?, token_number = ?, token_display = ?, status = 'WAITING', updated_at = ? WHERE id = ?`
        )
        .run(newDate, newTimeSlot, tokenNumber, tokenDisplay, ts, id);

      const updated = this.db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Record<string, unknown>;
      return this.mapAppointment(updated);
    });
  }

  async sendPatientToDoctorAtomic(
    id: string,
    receptionistId: string,
    receptionistName: string
  ): Promise<{ appointment: AppointmentRecord; notification: NotificationRecord }> {
    return this.runInTx(() => {
      const row = this.db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Record<string, unknown> | undefined;
      if (!row) throw new Error('Appointment not found');
      const current = this.mapAppointment(row);

      if (current.status === 'SENT_TO_DOCTOR') {
        throw new Error('Patient has already been sent to the doctor');
      }
      if (current.status === 'IN_CONSULTATION' || current.status === 'COMPLETED') {
        throw new Error(`Appointment is already ${current.status.replace(/_/g, ' ').toLowerCase()}`);
      }
      if (current.status === 'CANCELLED' || current.status === 'NO_SHOW') {
        throw new Error(`Cannot send a ${current.status.toLowerCase()} appointment to the doctor`);
      }

      const patRow = this.db.prepare('SELECT id FROM patients WHERE id = ?').get(current.patientId);
      if (!patRow) {
        throw new Error('Patient record is not registered');
      }

      const ts = nowIso();
      const res = this.db
        .prepare(
          `UPDATE appointments SET
            status = 'SENT_TO_DOCTOR',
            sent_to_doctor_at = ?,
            sent_by_receptionist_id = ?,
            sent_by_receptionist_name = ?,
            arrived_at = COALESCE(arrived_at, ?),
            updated_at = ?
           WHERE id = ? AND status IN ('WAITING', 'CALLED')`
        )
        .run(ts, receptionistId, receptionistName, ts, ts, id);

      if (res.changes === 0) {
        throw new Error('Appointment status changed concurrently; please refresh');
      }

      const notifId = generateId('ntf');
      this.db
        .prepare(
          `INSERT INTO notifications (
            id, target_role, type, title, message, appointment_id, patient_id, patient_code,
            patient_name, patient_mobile, token_display, appointment_time, booking_source,
            sent_at, sent_by_name, acknowledged, read, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)`
        )
        .run(
          notifId,
          'DOCTOR',
          'PATIENT_SENT_TO_DOCTOR',
          'New Patient Arrived',
          `${current.patientName} (${current.tokenDisplay}) has been sent to your cabin by ${receptionistName}.`,
          current.id,
          current.patientId,
          current.patientCode,
          current.patientName,
          current.patientMobile,
          current.tokenDisplay,
          current.timeSlot,
          current.bookingSource,
          ts,
          receptionistName,
          ts
        );

      const updatedApt = this.db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Record<string, unknown>;
      const createdNotif = this.db.prepare('SELECT * FROM notifications WHERE id = ?').get(notifId) as Record<string, unknown>;
      return {
        appointment: this.mapAppointment(updatedApt),
        notification: this.mapNotification(createdNotif),
      };
    });
  }

  async updateAppointmentStatusAtomic(
    id: string,
    newStatus: AppointmentStatus,
    actor: { userId: string; userName: string; role: UserRole | 'WHATSAPP_BOT' }
  ): Promise<AppointmentRecord> {
    return this.runInTx(() => {
      const row = this.db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Record<string, unknown> | undefined;
      if (!row) throw new Error('Appointment not found');
      const current = this.mapAppointment(row);

      if (actor.role === 'RECEPTIONIST') {
        if (newStatus === 'COMPLETED' || newStatus === 'IN_CONSULTATION') {
          throw new Error('Only the doctor can start or complete a medical consultation');
        }
        if (current.status === 'IN_CONSULTATION' || current.status === 'COMPLETED') {
          throw new Error('Cannot alter an appointment that is already in consultation or completed');
        }
      }

      const ts = nowIso();
      const calledAt = newStatus === 'CALLED' ? ts : current.calledAt ?? null;
      const startedAt = newStatus === 'IN_CONSULTATION' ? current.consultationStartedAt ?? ts : current.consultationStartedAt ?? null;
      const endedAt = newStatus === 'COMPLETED' ? ts : current.consultationEndedAt ?? null;

      this.db
        .prepare(
          `UPDATE appointments SET
            status = ?, called_at = ?, consultation_started_at = ?, consultation_ended_at = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(newStatus, calledAt, startedAt, endedAt, ts, id);

      const updated = this.db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Record<string, unknown>;
      return this.mapAppointment(updated);
    });
  }

  async getDailyStats(date: string): Promise<DailyStatsSummary> {
    const totalPatientsRow = this.db.prepare('SELECT COUNT(*) AS cnt FROM patients').get() as { cnt: number };
    const rows = this.db.prepare('SELECT status, booking_source FROM appointments WHERE date = ?').all(date) as {
      status: AppointmentStatus;
      booking_source: BookingSource;
    }[];

    let completedConsultations = 0;
    let waitingPatients = 0;
    let sentToDoctorCount = 0;
    let inConsultationCount = 0;
    let calledCount = 0;
    let cancelledAppointments = 0;
    let noShowAppointments = 0;
    let whatsappBookingsToday = 0;
    let walkInBookingsToday = 0;
    let receptionistBookingsToday = 0;

    for (const r of rows) {
      if (r.status === 'COMPLETED') completedConsultations++;
      if (r.status === 'WAITING') waitingPatients++;
      if (r.status === 'SENT_TO_DOCTOR') sentToDoctorCount++;
      if (r.status === 'IN_CONSULTATION') inConsultationCount++;
      if (r.status === 'CALLED') calledCount++;
      if (r.status === 'CANCELLED') cancelledAppointments++;
      if (r.status === 'NO_SHOW') noShowAppointments++;

      if (r.status !== 'CANCELLED') {
        if (r.booking_source === 'WHATSAPP') whatsappBookingsToday++;
        else if (r.booking_source === 'WALK_IN') walkInBookingsToday++;
        else receptionistBookingsToday++;
      }
    }

    const activeTotal = rows.filter((r) => r.status !== 'CANCELLED').length;
    const pendingAppointments = waitingPatients + calledCount + sentToDoctorCount + inConsultationCount;
    const whatsappSharePercent = activeTotal > 0 ? Math.round((whatsappBookingsToday / activeTotal) * 100) : 0;

    return {
      date,
      totalPatients: Number(totalPatientsRow.cnt),
      todayAppointments: rows.length,
      completedConsultations,
      pendingAppointments,
      waitingPatients,
      sentToDoctorCount,
      inConsultationCount,
      calledCount,
      cancelledAppointments,
      noShowAppointments,
      whatsappBookingsToday,
      walkInBookingsToday,
      receptionistBookingsToday,
      whatsappSharePercent,
    };
  }

  async listConsultationsByPatient(patientId: string): Promise<ConsultationRecord[]> {
    const rows = this.db
      .prepare('SELECT * FROM consultations WHERE patient_id = ? ORDER BY date DESC, created_at DESC')
      .all(patientId) as Record<string, unknown>[];
    return rows.map((r) => this.mapConsultation(r));
  }

  async findConsultationByAppointment(appointmentId: string): Promise<ConsultationRecord | null> {
    const row = this.db.prepare('SELECT * FROM consultations WHERE appointment_id = ?').get(appointmentId) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapConsultation(row) : null;
  }

  async saveConsultationAtomic(input: SaveConsultationInput): Promise<{
    consultation: ConsultationRecord;
    prescription: PrescriptionRecord | null;
    appointment: AppointmentRecord;
    payment: PaymentRecord | null;
  }> {
    return this.runInTx(() => {
      const aptRow = this.db.prepare('SELECT * FROM appointments WHERE id = ?').get(input.appointmentId) as
        | Record<string, unknown>
        | undefined;
      if (!aptRow) throw new Error('Appointment not found');
      const patRow = this.db.prepare('SELECT * FROM patients WHERE id = ?').get(input.patientId) as Record<string, unknown> | undefined;
      if (!patRow) throw new Error('Patient not found');
      const docRow = this.db.prepare('SELECT * FROM users WHERE id = ?').get(input.doctorId) as Record<string, unknown> | undefined;
      if (!docRow) throw new Error('Doctor not found');

      const ts = nowIso();
      const existingRow = this.db.prepare('SELECT * FROM consultations WHERE appointment_id = ?').get(input.appointmentId) as
        | Record<string, unknown>
        | undefined;

      const wasCompleted = existingRow && existingRow.status === 'COMPLETED';
      const consultationId = existingRow ? String(existingRow.id) : generateId('con');

      if (existingRow) {
        this.db
          .prepare(
            `UPDATE consultations SET
              symptoms = ?, observations = ?, diagnosis = ?, treatment_plan = ?,
              medicines_json = ?, follow_up_date = ?, doctor_private_notes = ?,
              consultation_fee = ?, status = ?, updated_at = ?
             WHERE id = ?`
          )
          .run(
            input.symptoms,
            input.observations,
            input.diagnosis,
            input.treatmentPlan,
            JSON.stringify(input.medicines),
            input.followUpDate ?? null,
            input.doctorPrivateNotes,
            input.consultationFee,
            input.status,
            ts,
            consultationId
          );
      } else {
        this.db
          .prepare(
            `INSERT INTO consultations (
              id, appointment_id, patient_id, patient_code, patient_name,
              doctor_id, doctor_name, date, symptoms, observations, diagnosis,
              treatment_plan, medicines_json, follow_up_date, doctor_private_notes,
              consultation_fee, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            consultationId,
            input.appointmentId,
            input.patientId,
            String(patRow.patient_code),
            String(patRow.full_name),
            input.doctorId,
            String(docRow.name),
            String(aptRow.date),
            input.symptoms,
            input.observations,
            input.diagnosis,
            input.treatmentPlan,
            JSON.stringify(input.medicines),
            input.followUpDate ?? null,
            input.doctorPrivateNotes,
            input.consultationFee,
            input.status,
            ts,
            ts
          );
      }

      // Sync appointment status
      if (input.status === 'COMPLETED') {
        this.db
          .prepare(
            `UPDATE appointments SET
              status = 'COMPLETED',
              consultation_started_at = COALESCE(consultation_started_at, ?),
              consultation_ended_at = ?,
              updated_at = ?
             WHERE id = ?`
          )
          .run(ts, ts, ts, input.appointmentId);

        if (!wasCompleted && aptRow.status !== 'COMPLETED') {
          this.db
            .prepare('UPDATE patients SET total_visits = total_visits + 1, last_visit = ?, updated_at = ? WHERE id = ?')
            .run(String(aptRow.date), ts, input.patientId);
        }
      } else if (aptRow.status === 'WAITING' || aptRow.status === 'CALLED' || aptRow.status === 'SENT_TO_DOCTOR') {
        this.db
          .prepare(
            `UPDATE appointments SET
              status = 'IN_CONSULTATION',
              consultation_started_at = COALESCE(consultation_started_at, ?),
              updated_at = ?
             WHERE id = ?`
          )
          .run(ts, ts, input.appointmentId);
      }

      let prescription: PrescriptionRecord | null = null;
      let payment: PaymentRecord | null = null;

      if (input.status === 'COMPLETED' || input.medicines.length > 0 || input.diagnosis.trim().length > 0) {
        const existingRx = this.db.prepare('SELECT * FROM prescriptions WHERE consultation_id = ?').get(consultationId) as
          | Record<string, unknown>
          | undefined;
        if (existingRx) {
          this.db
            .prepare(
              `UPDATE prescriptions SET diagnosis = ?, medicines_json = ?, treatment_plan = ?, follow_up_date = ?, updated_at = ? WHERE id = ?`
            )
            .run(
              input.diagnosis || 'General Consultation',
              JSON.stringify(input.medicines),
              input.treatmentPlan,
              input.followUpDate ?? null,
              ts,
              String(existingRx.id)
            );
          const rxRow = this.db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(String(existingRx.id)) as Record<string, unknown>;
          prescription = this.mapPrescription(rxRow);
        } else if (input.status === 'COMPLETED') {
          const rxCount = (this.db.prepare('SELECT COUNT(*) AS cnt FROM prescriptions').get() as { cnt: number }).cnt + 1;
          const rxId = generateId('rx');
          const rxCode = `RX-${String(aptRow.date).replace(/-/g, '')}-${String(rxCount).padStart(4, '0')}`;
          this.db
            .prepare(
              `INSERT INTO prescriptions (
                id, prescription_code, consultation_id, appointment_id, patient_id, patient_code,
                patient_name, patient_age, patient_gender, patient_mobile, doctor_id, doctor_name,
                doctor_qualification, doctor_registration_number, date, diagnosis, medicines_json,
                treatment_plan, follow_up_date, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              rxId,
              rxCode,
              consultationId,
              input.appointmentId,
              input.patientId,
              String(patRow.patient_code),
              String(patRow.full_name),
              Number(patRow.age),
              String(patRow.gender),
              String(patRow.mobile),
              input.doctorId,
              String(docRow.name),
              docRow.qualification ? String(docRow.qualification) : null,
              docRow.registration_number ? String(docRow.registration_number) : null,
              String(aptRow.date),
              input.diagnosis || 'General Consultation',
              JSON.stringify(input.medicines),
              input.treatmentPlan,
              input.followUpDate ?? null,
              ts,
              ts
            );
          const rxRow = this.db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(rxId) as Record<string, unknown>;
          prescription = this.mapPrescription(rxRow);
        }
      }

      if (input.status === 'COMPLETED' && input.consultationFee > 0) {
        const existingPay = this.db
          .prepare("SELECT * FROM payments WHERE category = 'CONSULTATION' AND reference_id = ?")
          .get(consultationId) as Record<string, unknown> | undefined;
        if (!existingPay) {
          const payCount = (this.db.prepare('SELECT COUNT(*) AS cnt FROM payments').get() as { cnt: number }).cnt + 1;
          const payId = generateId('pay');
          const receiptNumber = `RCP-${String(aptRow.date).replace(/-/g, '')}-${String(payCount).padStart(4, '0')}`;
          this.db
            .prepare(
              `INSERT INTO payments (
                id, receipt_number, category, reference_id, patient_id, patient_name,
                amount, method, status, date, notes, recorded_by_user_id, created_at, updated_at
              ) VALUES (?, ?, 'CONSULTATION', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              payId,
              receiptNumber,
              consultationId,
              input.patientId,
              String(patRow.full_name),
              input.consultationFee,
              input.paymentMethod ?? 'CASH',
              input.paymentStatus ?? 'PAID',
              String(aptRow.date),
              `Consultation fee for ${String(aptRow.appointment_code)}`,
              input.doctorId,
              ts,
              ts
            );
          const payRow = this.db.prepare('SELECT * FROM payments WHERE id = ?').get(payId) as Record<string, unknown>;
          payment = this.mapPayment(payRow);
        } else {
          if (String(existingPay.status) !== 'REFUNDED') {
            this.db
              .prepare('UPDATE payments SET amount = ?, method = ?, status = ?, updated_at = ? WHERE id = ?')
              .run(
                input.consultationFee,
                input.paymentMethod ?? String(existingPay.method),
                input.paymentStatus ?? String(existingPay.status),
                ts,
                String(existingPay.id)
              );
            const updatedPayRow = this.db
              .prepare('SELECT * FROM payments WHERE id = ?')
              .get(String(existingPay.id)) as Record<string, unknown>;
            payment = this.mapPayment(updatedPayRow);
          } else {
            payment = this.mapPayment(existingPay);
          }
        }
      }

      const conRow = this.db.prepare('SELECT * FROM consultations WHERE id = ?').get(consultationId) as Record<string, unknown>;
      const updatedAptRow = this.db.prepare('SELECT * FROM appointments WHERE id = ?').get(input.appointmentId) as Record<string, unknown>;
      return {
        consultation: this.mapConsultation(conRow),
        prescription,
        appointment: this.mapAppointment(updatedAptRow),
        payment,
      };
    });
  }

  async listPrescriptions(filters?: { patientId?: string; search?: string }): Promise<PrescriptionRecord[]> {
    let sql = 'SELECT * FROM prescriptions WHERE 1=1';
    const params: string[] = [];
    if (filters?.patientId) {
      sql += ' AND patient_id = ?';
      params.push(filters.patientId);
    }
    if (filters?.search && filters.search.trim()) {
      const q = `%${filters.search.trim()}%`;
      sql += ' AND (patient_name LIKE ? OR patient_code LIKE ? OR prescription_code LIKE ? OR diagnosis LIKE ?)';
      params.push(q, q, q, q);
    }
    sql += ' ORDER BY created_at DESC';
    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
    return rows.map((r) => this.mapPrescription(r));
  }

  async findPrescriptionById(id: string): Promise<PrescriptionRecord | null> {
    const row = this.db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? this.mapPrescription(row) : null;
  }

  async listMedicines(search?: string): Promise<MedicineRecord[]> {
    let sql = 'SELECT * FROM medicines WHERE 1=1';
    const params: string[] = [];
    if (search && search.trim()) {
      const q = `%${search.trim()}%`;
      sql += ' AND (name LIKE ? OR generic_name LIKE ? OR medicine_code LIKE ? OR batch_number LIKE ? OR manufacturer LIKE ?)';
      params.push(q, q, q, q, q);
    }
    sql += ' ORDER BY name ASC';
    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
    return rows.map((r) => this.mapMedicine(r));
  }

  async findMedicineById(id: string): Promise<MedicineRecord | null> {
    const row = this.db.prepare('SELECT * FROM medicines WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? this.mapMedicine(row) : null;
  }

  async createMedicine(input: CreateMedicineInput): Promise<MedicineRecord> {
    if (input.availableStock < 0) throw new Error('Stock cannot be negative');
    return this.runInTx(() => {
      const cnt = (this.db.prepare('SELECT COUNT(*) AS cnt FROM medicines').get() as { cnt: number }).cnt + 1;
      let seq = cnt;
      let code = `MED-${String(seq).padStart(4, '0')}`;
      while (this.db.prepare('SELECT id FROM medicines WHERE medicine_code = ?').get(code)) {
        seq += 1;
        code = `MED-${String(seq).padStart(4, '0')}`;
      }
      const id = generateId('med');
      const ts = nowIso();
      this.db
        .prepare(
          `INSERT INTO medicines (
            id, medicine_code, name, generic_name, manufacturer, batch_number,
            purchase_price, selling_price, available_stock, minimum_stock, expiry_date,
            supplier_name, supplier_contact, unit, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          code,
          input.name.trim(),
          input.genericName ?? null,
          input.manufacturer.trim(),
          input.batchNumber.trim(),
          input.purchasePrice,
          input.sellingPrice,
          input.availableStock,
          input.minimumStock,
          input.expiryDate,
          input.supplierName.trim(),
          input.supplierContact ?? null,
          input.unit,
          ts,
          ts
        );
      const row = this.db.prepare('SELECT * FROM medicines WHERE id = ?').get(id) as Record<string, unknown>;
      return this.mapMedicine(row);
    });
  }

  async updateMedicine(id: string, patch: Partial<Omit<MedicineRecord, 'id' | 'medicineCode' | 'createdAt'>>): Promise<MedicineRecord | null> {
    const existing = await this.findMedicineById(id);
    if (!existing) return null;
    if (patch.availableStock !== undefined && patch.availableStock < 0) {
      throw new Error('Available stock cannot be negative');
    }
    const ts = nowIso();
    this.db
      .prepare(
        `UPDATE medicines SET
          name = ?, generic_name = ?, manufacturer = ?, batch_number = ?,
          purchase_price = ?, selling_price = ?, available_stock = ?, minimum_stock = ?,
          expiry_date = ?, supplier_name = ?, supplier_contact = ?, unit = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        patch.name ?? existing.name,
        patch.genericName ?? existing.genericName ?? null,
        patch.manufacturer ?? existing.manufacturer,
        patch.batchNumber ?? existing.batchNumber,
        patch.purchasePrice ?? existing.purchasePrice,
        patch.sellingPrice ?? existing.sellingPrice,
        patch.availableStock ?? existing.availableStock,
        patch.minimumStock ?? existing.minimumStock,
        patch.expiryDate ?? existing.expiryDate,
        patch.supplierName ?? existing.supplierName,
        patch.supplierContact ?? existing.supplierContact ?? null,
        patch.unit ?? existing.unit,
        ts,
        id
      );
    return this.findMedicineById(id);
  }

  async adjustStockAtomic(input: AdjustStockInput): Promise<{ medicine: MedicineRecord; transaction: InventoryTransactionRecord }> {
    if (input.quantity <= 0) throw new Error('Quantity must be greater than zero');
    return this.runInTx(() => {
      const medRow = this.db.prepare('SELECT * FROM medicines WHERE id = ?').get(input.medicineId) as Record<string, unknown> | undefined;
      if (!medRow) throw new Error('Medicine not found');
      const med = this.mapMedicine(medRow);

      const isInbound = input.type === 'STOCK_IN' || input.type === 'PURCHASE';
      const newStock = isInbound ? med.availableStock + input.quantity : med.availableStock - input.quantity;
      if (newStock < 0) {
        throw new Error(`Insufficient stock for ${med.name}. Available: ${med.availableStock}`);
      }

      const ts = nowIso();
      this.db.prepare('UPDATE medicines SET available_stock = ?, updated_at = ? WHERE id = ?').run(newStock, ts, med.id);

      const txId = generateId('itx');
      const unitCost = input.unitCost ?? (isInbound ? med.purchasePrice : med.sellingPrice);
      const totalAmount = Number((unitCost * input.quantity).toFixed(2));
      this.db
        .prepare(
          `INSERT INTO inventory_transactions (
            id, medicine_id, medicine_name, batch_number, type, quantity,
            previous_stock, new_stock, unit_cost, total_amount, reference_id,
            notes, performed_by_user_id, performed_by_name, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          txId,
          med.id,
          med.name,
          med.batchNumber,
          input.type,
          input.quantity,
          med.availableStock,
          newStock,
          unitCost,
          totalAmount,
          null,
          input.notes ?? null,
          input.performedByUserId,
          input.performedByName,
          ts
        );

      const updatedMed = this.db.prepare('SELECT * FROM medicines WHERE id = ?').get(med.id) as Record<string, unknown>;
      const txRow = this.db.prepare('SELECT * FROM inventory_transactions WHERE id = ?').get(txId) as Record<string, unknown>;
      return {
        medicine: this.mapMedicine(updatedMed),
        transaction: this.mapInventoryTx(txRow),
      };
    });
  }

  private mapInventoryTx(row: Record<string, unknown>): InventoryTransactionRecord {
    return {
      id: String(row.id),
      medicineId: String(row.medicine_id),
      medicineName: String(row.medicine_name),
      batchNumber: String(row.batch_number),
      type: row.type as InventoryTransactionRecord['type'],
      quantity: Number(row.quantity),
      previousStock: Number(row.previous_stock),
      newStock: Number(row.new_stock),
      unitCost: Number(row.unit_cost),
      totalAmount: Number(row.total_amount),
      referenceId: row.reference_id ? String(row.reference_id) : undefined,
      notes: row.notes ? String(row.notes) : undefined,
      performedByUserId: String(row.performed_by_user_id),
      performedByName: String(row.performed_by_name),
      createdAt: String(row.created_at),
    };
  }

  async listInventoryTransactions(medicineId?: string): Promise<InventoryTransactionRecord[]> {
    const rows = medicineId
      ? (this.db
          .prepare('SELECT * FROM inventory_transactions WHERE medicine_id = ? ORDER BY created_at DESC LIMIT 200')
          .all(medicineId) as Record<string, unknown>[])
      : (this.db.prepare('SELECT * FROM inventory_transactions ORDER BY created_at DESC LIMIT 200').all() as Record<string, unknown>[]);
    return rows.map((r) => this.mapInventoryTx(r));
  }

  async recordPharmacySaleAtomic(input: RecordPharmacySaleInput): Promise<{
    sale: PharmacySaleRecord;
    medicine: MedicineRecord;
    payment: PaymentRecord;
  }> {
    if (input.quantity <= 0) throw new Error('Sale quantity must be at least 1');
    return this.runInTx(() => {
      const medRow = this.db.prepare('SELECT * FROM medicines WHERE id = ?').get(input.medicineId) as Record<string, unknown> | undefined;
      if (!medRow) throw new Error('Medicine not found');
      const med = this.mapMedicine(medRow);
      if (med.availableStock < input.quantity) {
        throw new Error(`Insufficient stock for ${med.name}. Available: ${med.availableStock}`);
      }

      let patientName: string | null = null;
      if (input.patientId) {
        const patRow = this.db.prepare('SELECT full_name FROM patients WHERE id = ?').get(input.patientId) as
          | { full_name: string }
          | undefined;
        if (patRow) patientName = patRow.full_name;
      }

      const ts = nowIso();
      const saleDate = todayDateStr();
      const newStock = med.availableStock - input.quantity;
      this.db.prepare('UPDATE medicines SET available_stock = ?, updated_at = ? WHERE id = ?').run(newStock, ts, med.id);

      const saleId = generateId('sal');
      const saleCount = (this.db.prepare('SELECT COUNT(*) AS cnt FROM pharmacy_sales').get() as { cnt: number }).cnt + 1;
      const transactionId = `PHM-${saleDate.replace(/-/g, '')}-${String(saleCount).padStart(4, '0')}`;
      const totalAmount = Number((med.sellingPrice * input.quantity).toFixed(2));

      this.db
        .prepare(
          `INSERT INTO pharmacy_sales (
            id, transaction_id, medicine_id, medicine_name, patient_id, patient_name,
            quantity, unit_price, total_amount, payment_method, sale_date, sold_by_user_id, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          saleId,
          transactionId,
          med.id,
          med.name,
          input.patientId ?? null,
          patientName,
          input.quantity,
          med.sellingPrice,
          totalAmount,
          input.paymentMethod,
          saleDate,
          input.soldByUserId,
          ts
        );

      const itxId = generateId('itx');
      this.db
        .prepare(
          `INSERT INTO inventory_transactions (
            id, medicine_id, medicine_name, batch_number, type, quantity,
            previous_stock, new_stock, unit_cost, total_amount, reference_id,
            notes, performed_by_user_id, performed_by_name, created_at
          ) VALUES (?, ?, ?, ?, 'SALE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          itxId,
          med.id,
          med.name,
          med.batchNumber,
          input.quantity,
          med.availableStock,
          newStock,
          med.sellingPrice,
          totalAmount,
          transactionId,
          `Pharmacy sale ${transactionId}`,
          input.soldByUserId,
          input.soldByName,
          ts
        );

      const payId = generateId('pay');
      const payCount = (this.db.prepare('SELECT COUNT(*) AS cnt FROM payments').get() as { cnt: number }).cnt + 1;
      const receiptNumber = `RCP-${saleDate.replace(/-/g, '')}-${String(payCount).padStart(4, '0')}`;
      this.db
        .prepare(
          `INSERT INTO payments (
            id, receipt_number, category, reference_id, patient_id, patient_name,
            amount, method, status, date, notes, recorded_by_user_id, created_at, updated_at
          ) VALUES (?, ?, 'PHARMACY', ?, ?, ?, ?, ?, 'PAID', ?, ?, ?, ?, ?)`
        )
        .run(
          payId,
          receiptNumber,
          saleId,
          input.patientId ?? null,
          patientName,
          totalAmount,
          input.paymentMethod,
          saleDate,
          `Pharmacy sale: ${med.name} x${input.quantity}`,
          input.soldByUserId,
          ts,
          ts
        );

      const saleRow = this.db.prepare('SELECT * FROM pharmacy_sales WHERE id = ?').get(saleId) as Record<string, unknown>;
      const updatedMedRow = this.db.prepare('SELECT * FROM medicines WHERE id = ?').get(med.id) as Record<string, unknown>;
      const payRow = this.db.prepare('SELECT * FROM payments WHERE id = ?').get(payId) as Record<string, unknown>;

      return {
        sale: this.mapSale(saleRow),
        medicine: this.mapMedicine(updatedMedRow),
        payment: this.mapPayment(payRow),
      };
    });
  }

  private mapSale(row: Record<string, unknown>): PharmacySaleRecord {
    return {
      id: String(row.id),
      transactionId: String(row.transaction_id),
      medicineId: String(row.medicine_id),
      medicineName: String(row.medicine_name),
      patientId: row.patient_id ? String(row.patient_id) : undefined,
      patientName: row.patient_name ? String(row.patient_name) : undefined,
      quantity: Number(row.quantity),
      unitPrice: Number(row.unit_price),
      totalAmount: Number(row.total_amount),
      paymentMethod: row.payment_method as PaymentMethod,
      saleDate: String(row.sale_date),
      soldByUserId: String(row.sold_by_user_id),
      createdAt: String(row.created_at),
    };
  }

  async listPharmacySales(fromDate?: string, toDate?: string): Promise<PharmacySaleRecord[]> {
    let sql = 'SELECT * FROM pharmacy_sales WHERE 1=1';
    const params: string[] = [];
    if (fromDate) {
      sql += ' AND sale_date >= ?';
      params.push(fromDate);
    }
    if (toDate) {
      sql += ' AND sale_date <= ?';
      params.push(toDate);
    }
    sql += ' ORDER BY created_at DESC';
    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
    return rows.map((r) => this.mapSale(r));
  }

  private mapPayment(row: Record<string, unknown>): PaymentRecord {
    return {
      id: String(row.id),
      receiptNumber: String(row.receipt_number),
      category: row.category as PaymentCategory,
      referenceId: String(row.reference_id),
      patientId: row.patient_id ? String(row.patient_id) : undefined,
      patientName: row.patient_name ? String(row.patient_name) : undefined,
      amount: Number(row.amount),
      method: row.method as PaymentMethod,
      status: row.status as PaymentStatus,
      date: String(row.date),
      notes: row.notes ? String(row.notes) : undefined,
      recordedByUserId: String(row.recorded_by_user_id),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  async listPayments(filters?: {
    fromDate?: string;
    toDate?: string;
    category?: PaymentCategory;
    status?: PaymentStatus;
  }): Promise<PaymentRecord[]> {
    let sql = 'SELECT * FROM payments WHERE 1=1';
    const params: string[] = [];
    if (filters?.fromDate) {
      sql += ' AND date >= ?';
      params.push(filters.fromDate);
    }
    if (filters?.toDate) {
      sql += ' AND date <= ?';
      params.push(filters.toDate);
    }
    if (filters?.category) {
      sql += ' AND category = ?';
      params.push(filters.category);
    }
    if (filters?.status) {
      sql += ' AND status = ?';
      params.push(filters.status);
    }
    sql += ' ORDER BY date DESC, created_at DESC';
    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
    return rows.map((r) => this.mapPayment(r));
  }

  async updatePaymentStatus(id: string, status: PaymentStatus, method?: PaymentMethod): Promise<PaymentRecord | null> {
    const existing = this.db.prepare('SELECT * FROM payments WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) return null;
    const ts = nowIso();
    this.db
      .prepare('UPDATE payments SET status = ?, method = ?, updated_at = ? WHERE id = ?')
      .run(status, method ?? String(existing.method), ts, id);
    const updated = this.db.prepare('SELECT * FROM payments WHERE id = ?').get(id) as Record<string, unknown>;
    return this.mapPayment(updated);
  }

  private mapWaMsg(row: Record<string, unknown>): WhatsAppMessageRecord {
    return {
      id: String(row.id),
      wamid: String(row.wamid),
      fromPhone: String(row.from_phone),
      toPhone: String(row.to_phone),
      direction: row.direction as WhatsAppMessageRecord['direction'],
      messageText: String(row.message_text),
      deliveryStatus: row.delivery_status as WhatsAppMessageRecord['deliveryStatus'],
      patientId: row.patient_id ? String(row.patient_id) : undefined,
      appointmentId: row.appointment_id ? String(row.appointment_id) : undefined,
      aiIntent: row.ai_intent ? String(row.ai_intent) : undefined,
      errorMessage: row.error_message ? String(row.error_message) : undefined,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  async findWhatsAppMessageByWamid(wamid: string): Promise<WhatsAppMessageRecord | null> {
    const row = this.db.prepare('SELECT * FROM whatsapp_messages WHERE wamid = ?').get(wamid) as Record<string, unknown> | undefined;
    return row ? this.mapWaMsg(row) : null;
  }

  async createWhatsAppMessage(
    input: Omit<WhatsAppMessageRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<WhatsAppMessageRecord> {
    const id = generateId('wam');
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO whatsapp_messages (
          id, wamid, from_phone, to_phone, direction, message_text, delivery_status,
          patient_id, appointment_id, ai_intent, error_message, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.wamid,
        input.fromPhone,
        input.toPhone,
        input.direction,
        input.messageText,
        input.deliveryStatus,
        input.patientId ?? null,
        input.appointmentId ?? null,
        input.aiIntent ?? null,
        input.errorMessage ?? null,
        ts,
        ts
      );
    const row = this.db.prepare('SELECT * FROM whatsapp_messages WHERE id = ?').get(id) as Record<string, unknown>;
    return this.mapWaMsg(row);
  }

  async updateWhatsAppDeliveryStatus(
    wamid: string,
    status: WhatsAppMessageRecord['deliveryStatus'],
    errorMessage?: string
  ): Promise<void> {
    this.db
      .prepare('UPDATE whatsapp_messages SET delivery_status = ?, error_message = COALESCE(?, error_message), updated_at = ? WHERE wamid = ?')
      .run(status, errorMessage ?? null, nowIso(), wamid);
  }

  async listWhatsAppMessages(limit = 100): Promise<WhatsAppMessageRecord[]> {
    const rows = this.db
      .prepare('SELECT * FROM whatsapp_messages ORDER BY created_at DESC LIMIT ?')
      .all(limit) as Record<string, unknown>[];
    return rows.map((r) => this.mapWaMsg(r));
  }

  async getRecentWhatsAppConversation(phone: string, limit = 10): Promise<WhatsAppMessageRecord[]> {
    const rows = this.db
      .prepare('SELECT * FROM whatsapp_messages WHERE from_phone = ? OR to_phone = ? ORDER BY created_at DESC LIMIT ?')
      .all(phone, phone, limit) as Record<string, unknown>[];
    return rows.map((r) => this.mapWaMsg(r)).reverse();
  }

  async createNotification(input: CreateNotificationInput): Promise<NotificationRecord> {
    const id = generateId('ntf');
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO notifications (
          id, target_role, type, title, message, appointment_id, patient_id, patient_code,
          patient_name, patient_mobile, token_display, appointment_time, booking_source,
          sent_at, sent_by_name, acknowledged, read, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)`
      )
      .run(
        id,
        input.targetRole,
        input.type,
        input.title,
        input.message,
        input.appointmentId ?? null,
        input.patientId ?? null,
        input.patientCode ?? null,
        input.patientName ?? null,
        input.patientMobile ?? null,
        input.tokenDisplay ?? null,
        input.appointmentTime ?? null,
        input.bookingSource ?? null,
        input.sentAt ?? null,
        input.sentByName ?? null,
        ts
      );
    const row = this.db.prepare('SELECT * FROM notifications WHERE id = ?').get(id) as Record<string, unknown>;
    return this.mapNotification(row);
  }

  async listNotifications(role: UserRole, onlyUnread = false): Promise<NotificationRecord[]> {
    let sql = "SELECT * FROM notifications WHERE (target_role = ? OR target_role = 'ALL')";
    if (onlyUnread) sql += ' AND read = 0';
    sql += ' ORDER BY created_at DESC LIMIT 80';
    const rows = this.db.prepare(sql).all(role) as Record<string, unknown>[];
    return rows.map((r) => this.mapNotification(r));
  }

  async listUnacknowledgedArrivals(): Promise<NotificationRecord[]> {
    const rows = this.db
      .prepare(
        "SELECT * FROM notifications WHERE target_role = 'DOCTOR' AND type = 'PATIENT_SENT_TO_DOCTOR' AND acknowledged = 0 ORDER BY created_at DESC"
      )
      .all() as Record<string, unknown>[];
    return rows.map((r) => this.mapNotification(r));
  }

  async acknowledgeNotification(id: string): Promise<NotificationRecord | null> {
    const ts = nowIso();
    this.db
      .prepare('UPDATE notifications SET acknowledged = 1, acknowledged_at = ?, read = 1 WHERE id = ?')
      .run(ts, id);
    const row = this.db.prepare('SELECT * FROM notifications WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? this.mapNotification(row) : null;
  }

  async markAllNotificationsRead(role: UserRole): Promise<void> {
    this.db.prepare("UPDATE notifications SET read = 1 WHERE target_role = ? OR target_role = 'ALL'").run(role);
  }

  async createAuditLog(input: Omit<AuditLogRecord, 'id' | 'createdAt'>): Promise<AuditLogRecord> {
    const id = generateId('aud');
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO audit_logs (id, user_id, user_name, user_role, action, entity_type, entity_id, details, ip_address, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.userId ?? null,
        input.userName ?? null,
        input.userRole ?? null,
        input.action,
        input.entityType,
        input.entityId ?? null,
        input.details,
        input.ipAddress ?? null,
        ts
      );
    return {
      id,
      ...input,
      createdAt: ts,
    };
  }

  async listAuditLogs(limit = 100): Promise<AuditLogRecord[]> {
    const rows = this.db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?').all(limit) as Record<string, unknown>[];
    return rows.map((row) => ({
      id: String(row.id),
      userId: row.user_id ? String(row.user_id) : undefined,
      userName: row.user_name ? String(row.user_name) : undefined,
      userRole: row.user_role ? (row.user_role as AuditLogRecord['userRole']) : undefined,
      action: String(row.action),
      entityType: String(row.entity_type),
      entityId: row.entity_id ? String(row.entity_id) : undefined,
      details: String(row.details),
      ipAddress: row.ip_address ? String(row.ip_address) : undefined,
      createdAt: String(row.created_at),
    }));
  }
}
