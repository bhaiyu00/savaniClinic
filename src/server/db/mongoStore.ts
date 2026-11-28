import mongoose from 'mongoose';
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
} from '../../shared/types';
import { MongoModels } from './mongoSchemas';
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
} from './types';

function todayDateStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toId(doc: { _id: unknown }): string {
  return String(doc._id);
}

export class MongoClinicStore implements ClinicStore {
  public readonly driverName = 'mongodb' as const;

  private mapUser(doc: any): StoredUser {
    return {
      id: toId(doc),
      name: doc.name,
      email: doc.email,
      passwordHash: doc.passwordHash,
      role: doc.role,
      active: Boolean(doc.active),
      specialization: doc.specialization,
      qualification: doc.qualification,
      registrationNumber: doc.registrationNumber,
      phone: doc.phone,
      createdAt: new Date(doc.createdAt).toISOString(),
      updatedAt: new Date(doc.updatedAt).toISOString(),
    };
  }

  private stripPassword(user: StoredUser): UserDTO {
    const { passwordHash: _ignored, ...rest } = user;
    return rest;
  }

  private mapPatient(doc: any): PatientBasic {
    return {
      id: toId(doc),
      patientCode: doc.patientCode,
      fullName: doc.fullName,
      mobile: doc.mobile,
      age: doc.age,
      dateOfBirth: doc.dateOfBirth,
      gender: doc.gender,
      address: doc.address ?? '',
      category: doc.category,
      registrationDate: doc.registrationDate,
      lastVisit: doc.lastVisit,
      totalVisits: doc.totalVisits ?? 0,
      createdAt: new Date(doc.createdAt).toISOString(),
      updatedAt: new Date(doc.updatedAt).toISOString(),
    };
  }

  private mapAppointment(doc: any): AppointmentRecord {
    return {
      id: toId(doc),
      appointmentCode: doc.appointmentCode,
      patientId: String(doc.patientId),
      patientCode: doc.patientCode,
      patientName: doc.patientName,
      patientMobile: doc.patientMobile,
      doctorId: String(doc.doctorId),
      doctorName: doc.doctorName,
      date: doc.date,
      timeSlot: doc.timeSlot,
      tokenNumber: doc.tokenNumber,
      tokenDisplay: doc.tokenDisplay,
      bookingSource: doc.bookingSource,
      appointmentType: doc.appointmentType,
      status: doc.status,
      notes: doc.notes,
      sentToDoctorAt: doc.sentToDoctorAt,
      sentByReceptionistId: doc.sentByReceptionistId,
      sentByReceptionistName: doc.sentByReceptionistName,
      calledAt: doc.calledAt,
      consultationStartedAt: doc.consultationStartedAt,
      consultationEndedAt: doc.consultationEndedAt,
      arrivedAt: doc.arrivedAt,
      createdByUserId: doc.createdByUserId,
      createdAt: new Date(doc.createdAt).toISOString(),
      updatedAt: new Date(doc.updatedAt).toISOString(),
    };
  }

  private mapConsultation(doc: any): ConsultationRecord {
    return {
      id: toId(doc),
      appointmentId: String(doc.appointmentId),
      patientId: String(doc.patientId),
      patientCode: doc.patientCode,
      patientName: doc.patientName,
      doctorId: String(doc.doctorId),
      doctorName: doc.doctorName,
      date: doc.date,
      symptoms: doc.symptoms ?? '',
      observations: doc.observations ?? '',
      diagnosis: doc.diagnosis ?? '',
      treatmentPlan: doc.treatmentPlan ?? '',
      medicines: doc.medicines ?? [],
      followUpDate: doc.followUpDate,
      doctorPrivateNotes: doc.doctorPrivateNotes ?? '',
      consultationFee: doc.consultationFee ?? 0,
      status: doc.status,
      createdAt: new Date(doc.createdAt).toISOString(),
      updatedAt: new Date(doc.updatedAt).toISOString(),
    };
  }

  private mapPrescription(doc: any): PrescriptionRecord {
    return {
      id: toId(doc),
      prescriptionCode: doc.prescriptionCode,
      consultationId: String(doc.consultationId),
      appointmentId: String(doc.appointmentId),
      patientId: String(doc.patientId),
      patientCode: doc.patientCode,
      patientName: doc.patientName,
      patientAge: doc.patientAge,
      patientGender: doc.patientGender,
      patientMobile: doc.patientMobile,
      doctorId: String(doc.doctorId),
      doctorName: doc.doctorName,
      doctorQualification: doc.doctorQualification,
      doctorRegistrationNumber: doc.doctorRegistrationNumber,
      date: doc.date,
      diagnosis: doc.diagnosis,
      medicines: doc.medicines ?? [],
      treatmentPlan: doc.treatmentPlan ?? '',
      followUpDate: doc.followUpDate,
      createdAt: new Date(doc.createdAt).toISOString(),
      updatedAt: new Date(doc.updatedAt).toISOString(),
    };
  }

  private mapMedicine(doc: any): MedicineRecord {
    return {
      id: toId(doc),
      medicineCode: doc.medicineCode,
      name: doc.name,
      genericName: doc.genericName,
      manufacturer: doc.manufacturer,
      batchNumber: doc.batchNumber,
      purchasePrice: doc.purchasePrice,
      sellingPrice: doc.sellingPrice,
      availableStock: doc.availableStock,
      minimumStock: doc.minimumStock,
      expiryDate: doc.expiryDate,
      supplierName: doc.supplierName,
      supplierContact: doc.supplierContact,
      unit: doc.unit,
      createdAt: new Date(doc.createdAt).toISOString(),
      updatedAt: new Date(doc.updatedAt).toISOString(),
    };
  }

  private mapNotification(doc: any): NotificationRecord {
    return {
      id: toId(doc),
      targetRole: doc.targetRole,
      type: doc.type,
      title: doc.title,
      message: doc.message,
      appointmentId: doc.appointmentId,
      patientId: doc.patientId,
      patientCode: doc.patientCode,
      patientName: doc.patientName,
      patientMobile: doc.patientMobile,
      tokenDisplay: doc.tokenDisplay,
      appointmentTime: doc.appointmentTime,
      bookingSource: doc.bookingSource,
      sentAt: doc.sentAt,
      sentByName: doc.sentByName,
      acknowledged: Boolean(doc.acknowledged),
      acknowledgedAt: doc.acknowledgedAt,
      read: Boolean(doc.read),
      createdAt: new Date(doc.createdAt).toISOString(),
    };
  }

  async countUsers(): Promise<number> {
    return MongoModels.User.countDocuments();
  }

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const doc = await MongoModels.User.findOne({ email: email.trim().toLowerCase() }).lean();
    return doc ? this.mapUser(doc) : null;
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    if (!mongoose.isValidObjectId(id)) return null;
    const doc = await MongoModels.User.findById(id).lean();
    return doc ? this.mapUser(doc) : null;
  }

  async listUsers(role?: UserRole): Promise<UserDTO[]> {
    const query = role ? { role } : {};
    const docs = await MongoModels.User.find(query).sort({ createdAt: -1 }).lean();
    return docs.map((d) => this.stripPassword(this.mapUser(d)));
  }

  async getPrimaryDoctor(): Promise<UserDTO | null> {
    const doc = await MongoModels.User.findOne({ role: 'DOCTOR', active: true }).sort({ createdAt: 1 }).lean();
    return doc ? this.stripPassword(this.mapUser(doc)) : null;
  }

  async createUser(input: CreateUserInput): Promise<UserDTO> {
    const doc = await MongoModels.User.create({
      ...input,
      email: input.email.trim().toLowerCase(),
      active: input.active ?? true,
    });
    return this.stripPassword(this.mapUser(doc.toObject()));
  }

  async updateUser(id: string, patch: Partial<Omit<StoredUser, 'id' | 'createdAt'>>): Promise<UserDTO | null> {
    if (!mongoose.isValidObjectId(id)) return null;
    const doc = await MongoModels.User.findByIdAndUpdate(id, { $set: patch }, { new: true }).lean();
    return doc ? this.stripPassword(this.mapUser(doc)) : null;
  }

  async getSettings(): Promise<ClinicSettingsRecord> {
    let doc = await MongoModels.ClinicSettings.findOne({ singletonKey: 'SAVANI_CLINIC_SETTINGS' }).lean();
    if (!doc) {
      doc = (await MongoModels.ClinicSettings.create({ singletonKey: 'SAVANI_CLINIC_SETTINGS' })).toObject();
    }
    return {
      id: toId(doc),
      clinicName: doc.clinicName,
      clinicAddress: doc.clinicAddress,
      clinicPhone: doc.clinicPhone,
      clinicEmail: doc.clinicEmail,
      doctorDisplayName: doc.doctorDisplayName,
      doctorQualification: doc.doctorQualification,
      doctorRegistrationNumber: doc.doctorRegistrationNumber,
      morningStart: doc.morningStart,
      morningEnd: doc.morningEnd,
      eveningStart: doc.eveningStart,
      eveningEnd: doc.eveningEnd,
      workingDays: doc.workingDays,
      slotDurationMinutes: doc.slotDurationMinutes,
      dailyCapacity: doc.dailyCapacity,
      tokenPrefix: doc.tokenPrefix,
      defaultConsultationFee: doc.defaultConsultationFee,
      lowStockThresholdDefault: doc.lowStockThresholdDefault,
      expiryWarningDays: doc.expiryWarningDays,
      whatsappAutoReplyEnabled: Boolean(doc.whatsappAutoReplyEnabled),
      whatsappReminderEnabled: Boolean(doc.whatsappReminderEnabled),
      updatedAt: new Date(doc.updatedAt).toISOString(),
    };
  }

  async updateSettings(patch: Partial<Omit<ClinicSettingsRecord, 'id' | 'updatedAt'>>): Promise<ClinicSettingsRecord> {
    await MongoModels.ClinicSettings.findOneAndUpdate(
      { singletonKey: 'SAVANI_CLINIC_SETTINGS' },
      { $set: patch },
      { upsert: true, new: true }
    );
    return this.getSettings();
  }

  async listPatients(search?: string, category?: PatientCategory): Promise<PatientBasic[]> {
    const query: Record<string, any> = {};
    if (category) query.category = category;
    if (search && search.trim()) {
      const rx = new RegExp(escapeRegex(search.trim()), 'i');
      query.$or = [{ fullName: rx }, { mobile: rx }, { patientCode: rx }];
    }
    const docs = await MongoModels.Patient.find(query).sort({ createdAt: -1 }).lean();
    return docs.map((d) => this.mapPatient(d));
  }

  async findPatientById(id: string): Promise<PatientBasic | null> {
    if (!mongoose.isValidObjectId(id)) return null;
    const doc = await MongoModels.Patient.findById(id).lean();
    return doc ? this.mapPatient(doc) : null;
  }

  async findPatientByMobile(mobile: string): Promise<PatientBasic | null> {
    const normalized = mobile.replace(/[\s\-()]/g, '');
    let doc = await MongoModels.Patient.findOne({ mobile: new RegExp(`^${escapeRegex(normalized)}$`, 'i') }).lean();
    if (!doc) {
      const digits = normalized.replace(/\D/g, '');
      if (digits.length >= 10) {
        const suffix = digits.slice(-10);
        const tailPattern = suffix.split('').join('[\\s\\-()]*');
        doc = await MongoModels.Patient.findOne({ mobile: new RegExp(`${tailPattern}$`) }).lean();
      }
    }
    return doc ? this.mapPatient(doc) : null;
  }

  async createPatient(input: CreatePatientInput): Promise<PatientBasic> {
    const existing = await this.findPatientByMobile(input.mobile);
    if (existing) throw new Error('A patient with this mobile number already exists');
    const count = await MongoModels.Patient.countDocuments();
    const patientCode = `SC-P-${String(count + 1).padStart(4, '0')}`;
    const doc = await MongoModels.Patient.create({
      ...input,
      patientCode,
      registrationDate: todayDateStr(),
      totalVisits: 0,
    });
    return this.mapPatient(doc.toObject());
  }

  async updatePatient(id: string, patch: Partial<Omit<PatientBasic, 'id' | 'patientCode' | 'createdAt'>>): Promise<PatientBasic | null> {
    if (!mongoose.isValidObjectId(id)) return null;
    const doc = await MongoModels.Patient.findByIdAndUpdate(id, { $set: patch }, { new: true }).lean();
    return doc ? this.mapPatient(doc) : null;
  }

  async mergePatientsAtomic(primaryId: string, duplicateId: string): Promise<PatientBasic> {
    if (primaryId === duplicateId) throw new Error('Cannot merge a patient with themselves');
    const primary = await MongoModels.Patient.findById(primaryId);
    const dup = await MongoModels.Patient.findById(duplicateId);
    if (!primary || !dup) throw new Error('Patient record not found');

    await MongoModels.Appointment.updateMany(
      { patientId: dup._id },
      { $set: { patientId: primary._id, patientCode: primary.patientCode, patientName: primary.fullName, patientMobile: primary.mobile } }
    );
    await MongoModels.Consultation.updateMany(
      { patientId: dup._id },
      { $set: { patientId: primary._id, patientCode: primary.patientCode, patientName: primary.fullName } }
    );
    await MongoModels.Prescription.updateMany(
      { patientId: dup._id },
      { $set: { patientId: primary._id, patientCode: primary.patientCode, patientName: primary.fullName } }
    );
    await MongoModels.PharmacySale.updateMany(
      { patientId: dup._id },
      { $set: { patientId: primary._id, patientName: primary.fullName } }
    );
    await MongoModels.Payment.updateMany(
      { patientId: dup._id },
      { $set: { patientId: primary._id, patientName: primary.fullName } }
    );
    await MongoModels.WhatsAppMessage.updateMany({ patientId: String(dup._id) }, { $set: { patientId: String(primary._id) } });
    await MongoModels.Notification.updateMany(
      { patientId: String(dup._id) },
      { $set: { patientId: String(primary._id), patientCode: primary.patientCode } }
    );

    primary.totalVisits += dup.totalVisits;
    if (!primary.lastVisit || (dup.lastVisit && dup.lastVisit > primary.lastVisit)) {
      primary.lastVisit = dup.lastVisit;
    }
    await primary.save();
    await dup.deleteOne();
    return this.mapPatient(primary.toObject());
  }

  async deletePatientAtomic(
    id: string,
    actor: { userId: string; userName: string; userRole: UserRole; ipAddress?: string }
  ): Promise<boolean> {
    if (!mongoose.isValidObjectId(id)) return false;

    const session = await mongoose.startSession();
    let deleted = false;
    try {
      await session.withTransaction(async () => {
        const patient = await MongoModels.Patient.findById(id).session(session).lean();
        if (!patient) return;

        const patientId = patient._id;
        const patientIdString = String(patient._id);
        const phoneDigits = patient.mobile.replace(/\D/g, '');
        const phoneVariants = [...new Set([patient.mobile, phoneDigits, phoneDigits ? `+${phoneDigits}` : ''])].filter(Boolean);
        const appointments = await MongoModels.Appointment.find({ patientId }).select('_id').session(session).lean();
        const consultations = await MongoModels.Consultation.find({ patientId }).select('_id').session(session).lean();
        const prescriptions = await MongoModels.Prescription.find({ patientId }).select('_id').session(session).lean();
        const sales = await MongoModels.PharmacySale.find({ patientId }).select('_id transactionId').session(session).lean();
        const payments = await MongoModels.Payment.find({ patientId }).select('_id').session(session).lean();
        const appointmentIds = appointments.map((record) => String(record._id));
        const consultationIds = consultations.map((record) => String(record._id));
        const prescriptionIds = prescriptions.map((record) => String(record._id));
        const saleIds = sales.map((record) => String(record._id));
        const paymentIds = payments.map((record) => String(record._id));
        const saleTransactionIds = sales.map((record) => record.transactionId);
        const relatedEntityIds = [
          patientIdString,
          ...appointmentIds,
          ...consultationIds,
          ...prescriptionIds,
          ...saleIds,
          ...paymentIds,
        ];

        await MongoModels.Appointment.deleteMany({ patientId }, { session });
        await MongoModels.Consultation.deleteMany({ patientId }, { session });
        await MongoModels.Prescription.deleteMany({ patientId }, { session });
        await MongoModels.PharmacySale.deleteMany({ patientId }, { session });
        await MongoModels.Payment.deleteMany(
          { $or: [{ patientId }, { referenceId: { $in: [...consultationIds, ...saleIds] } }] },
          { session }
        );
        await MongoModels.InventoryTransaction.deleteMany({ referenceId: { $in: saleTransactionIds } }, { session });
        await MongoModels.WhatsAppMessage.deleteMany(
          {
            $or: [
              { patientId: patientIdString },
              { appointmentId: { $in: appointmentIds } },
              { fromPhone: { $in: phoneVariants } },
              { toPhone: { $in: phoneVariants } },
            ],
          },
          { session }
        );
        await MongoModels.Notification.deleteMany(
          {
            $or: [
              { patientId: patientIdString },
              { appointmentId: { $in: appointmentIds } },
              { patientMobile: { $in: phoneVariants } },
            ],
          },
          { session }
        );
        await MongoModels.AuditLog.deleteMany({ entityId: { $in: relatedEntityIds } }, { session });

        const result = await MongoModels.Patient.deleteOne({ _id: patientId }, { session });
        if (result.deletedCount !== 1) return;

        await MongoModels.AuditLog.create(
          [{
            userId: actor.userId,
            userName: actor.userName,
            userRole: actor.userRole,
            action: 'PATIENT_PERMANENTLY_DELETED',
            entityType: 'PATIENT',
            details: 'Permanently deleted a patient and all linked records',
            ipAddress: actor.ipAddress,
          }],
          { session }
        );
        deleted = true;
      });
      return deleted;
    } finally {
      await session.endSession();
    }
  }

  async listAppointments(filters?: {
    date?: string;
    status?: AppointmentStatus;
    source?: BookingSource;
    patientId?: string;
    search?: string;
  }): Promise<AppointmentRecord[]> {
    const query: Record<string, any> = {};
    if (filters?.date) query.date = filters.date;
    if (filters?.status) query.status = filters.status;
    if (filters?.source) query.bookingSource = filters.source;
    if (filters?.patientId && mongoose.isValidObjectId(filters.patientId)) query.patientId = filters.patientId;
    if (filters?.search && filters.search.trim()) {
      const rx = new RegExp(escapeRegex(filters.search.trim()), 'i');
      query.$or = [{ patientName: rx }, { patientMobile: rx }, { patientCode: rx }, { tokenDisplay: rx }, { appointmentCode: rx }];
    }
    const docs = await MongoModels.Appointment.find(query).sort({ date: -1, tokenNumber: 1 }).lean();
    return docs.map((d) => this.mapAppointment(d));
  }

  async findAppointmentById(id: string): Promise<AppointmentRecord | null> {
    if (!mongoose.isValidObjectId(id)) return null;
    const doc = await MongoModels.Appointment.findById(id).lean();
    return doc ? this.mapAppointment(doc) : null;
  }

  async getBookedSlots(date: string, doctorId: string): Promise<string[]> {
    const docs = await MongoModels.Appointment.find({
      date,
      doctorId,
      status: { $nin: ['CANCELLED', 'NO_SHOW'] },
    })
      .select('timeSlot')
      .lean();
    return docs.map((d) => d.timeSlot);
  }

  async createAppointmentAtomic(input: CreateAppointmentInput): Promise<AppointmentRecord> {
    const settings = await this.getSettings();
    const patient = await MongoModels.Patient.findById(input.patientId).lean();
    if (!patient) throw new Error('Patient not found');
    const doctor = await MongoModels.User.findById(input.doctorId).lean();
    if (!doctor) throw new Error('Doctor not found');

    const activeCount = await MongoModels.Appointment.countDocuments({
      date: input.date,
      status: { $nin: ['CANCELLED', 'NO_SHOW'] },
    });
    if (activeCount >= settings.dailyCapacity) {
      throw new Error('Daily appointment capacity reached for this date');
    }

    const slotConflict = await MongoModels.Appointment.findOne({
      doctorId: input.doctorId,
      date: input.date,
      timeSlot: input.timeSlot,
      status: { $nin: ['CANCELLED', 'NO_SHOW'] },
    }).lean();
    if (slotConflict) {
      throw new Error(`Time slot ${input.timeSlot} on ${input.date} is already booked`);
    }

    const counter = await MongoModels.QueueCounter.findOneAndUpdate(
      { date: input.date },
      { $inc: { lastTokenNumber: 1 } },
      { upsert: true, new: true }
    );
    const tokenNumber = counter.lastTokenNumber;
    const tokenDisplay = `${settings.tokenPrefix}-${String(tokenNumber).padStart(2, '0')}`;
    const appointmentCode = `APT-${input.date.replace(/-/g, '')}-${String(tokenNumber).padStart(3, '0')}`;

    const doc = await MongoModels.Appointment.create({
      appointmentCode,
      patientId: patient._id,
      patientCode: patient.patientCode,
      patientName: patient.fullName,
      patientMobile: patient.mobile,
      doctorId: doctor._id,
      doctorName: doctor.name,
      date: input.date,
      timeSlot: input.timeSlot,
      tokenNumber,
      tokenDisplay,
      bookingSource: input.bookingSource,
      appointmentType: input.appointmentType,
      status: 'WAITING',
      notes: input.notes,
      createdByUserId: input.createdByUserId,
    });
    return this.mapAppointment(doc.toObject());
  }

  async rescheduleAppointmentAtomic(id: string, newDate: string, newTimeSlot: string): Promise<AppointmentRecord> {
    const settings = await this.getSettings();
    const current = await MongoModels.Appointment.findById(id);
    if (!current) throw new Error('Appointment not found');
    if (current.status === 'COMPLETED' || current.status === 'CANCELLED') {
      throw new Error(`Cannot reschedule a ${current.status.toLowerCase()} appointment`);
    }

    const conflict = await MongoModels.Appointment.findOne({
      _id: { $ne: current._id },
      doctorId: current.doctorId,
      date: newDate,
      timeSlot: newTimeSlot,
      status: { $nin: ['CANCELLED', 'NO_SHOW'] },
    }).lean();
    if (conflict) throw new Error(`Time slot ${newTimeSlot} on ${newDate} is already booked`);

    if (newDate !== current.date) {
      const counter = await MongoModels.QueueCounter.findOneAndUpdate(
        { date: newDate },
        { $inc: { lastTokenNumber: 1 } },
        { upsert: true, new: true }
      );
      current.tokenNumber = counter.lastTokenNumber;
      current.tokenDisplay = `${settings.tokenPrefix}-${String(counter.lastTokenNumber).padStart(2, '0')}`;
    }
    current.date = newDate;
    current.timeSlot = newTimeSlot;
    current.status = 'WAITING';
    await current.save();
    return this.mapAppointment(current.toObject());
  }

  async sendPatientToDoctorAtomic(
    id: string,
    receptionistId: string,
    receptionistName: string
  ): Promise<{ appointment: AppointmentRecord; notification: NotificationRecord }> {
    const ts = new Date().toISOString();
    const updated = await MongoModels.Appointment.findOneAndUpdate(
      { _id: id, status: { $in: ['WAITING', 'CALLED'] } },
      {
        $set: {
          status: 'SENT_TO_DOCTOR',
          sentToDoctorAt: ts,
          sentByReceptionistId: receptionistId,
          sentByReceptionistName: receptionistName,
          arrivedAt: ts,
        },
      },
      { new: true }
    ).lean();

    if (!updated) {
      const existing = await this.findAppointmentById(id);
      if (!existing) throw new Error('Appointment not found');
      if (existing.status === 'SENT_TO_DOCTOR') throw new Error('Patient has already been sent to the doctor');
      throw new Error(`Cannot send appointment with status ${existing.status}`);
    }

    const notifDoc = await MongoModels.Notification.create({
      targetRole: 'DOCTOR',
      type: 'PATIENT_SENT_TO_DOCTOR',
      title: 'New Patient Arrived',
      message: `${updated.patientName} (${updated.tokenDisplay}) has been sent to your cabin by ${receptionistName}.`,
      appointmentId: String(updated._id),
      patientId: String(updated.patientId),
      patientCode: updated.patientCode,
      patientName: updated.patientName,
      patientMobile: updated.patientMobile,
      tokenDisplay: updated.tokenDisplay,
      appointmentTime: updated.timeSlot,
      bookingSource: updated.bookingSource,
      sentAt: ts,
      sentByName: receptionistName,
      acknowledged: false,
      read: false,
    });

    return {
      appointment: this.mapAppointment(updated),
      notification: this.mapNotification(notifDoc.toObject()),
    };
  }

  async updateAppointmentStatusAtomic(
    id: string,
    newStatus: AppointmentStatus,
    actor: { userId: string; userName: string; role: UserRole | 'WHATSAPP_BOT' }
  ): Promise<AppointmentRecord> {
    const current = await MongoModels.Appointment.findById(id);
    if (!current) throw new Error('Appointment not found');

    if (actor.role === 'RECEPTIONIST') {
      if (newStatus === 'COMPLETED' || newStatus === 'IN_CONSULTATION') {
        throw new Error('Only the doctor can start or complete a medical consultation');
      }
      if (current.status === 'IN_CONSULTATION' || current.status === 'COMPLETED') {
        throw new Error('Cannot alter an appointment that is already in consultation or completed');
      }
    }

    const ts = new Date().toISOString();
    current.status = newStatus;
    if (newStatus === 'CALLED') current.calledAt = ts;
    if (newStatus === 'IN_CONSULTATION' && !current.consultationStartedAt) current.consultationStartedAt = ts;
    if (newStatus === 'COMPLETED') current.consultationEndedAt = ts;
    await current.save();
    return this.mapAppointment(current.toObject());
  }

  async getDailyStats(date: string): Promise<DailyStatsSummary> {
    const totalPatients = await MongoModels.Patient.countDocuments();
    const rows = await MongoModels.Appointment.find({ date }).select('status bookingSource').lean();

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
        if (r.bookingSource === 'WHATSAPP') whatsappBookingsToday++;
        else if (r.bookingSource === 'WALK_IN') walkInBookingsToday++;
        else receptionistBookingsToday++;
      }
    }

    const activeTotal = rows.filter((r) => r.status !== 'CANCELLED').length;
    const pendingAppointments = waitingPatients + calledCount + sentToDoctorCount + inConsultationCount;
    const whatsappSharePercent = activeTotal > 0 ? Math.round((whatsappBookingsToday / activeTotal) * 100) : 0;

    return {
      date,
      totalPatients,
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
    if (!mongoose.isValidObjectId(patientId)) return [];
    const docs = await MongoModels.Consultation.find({ patientId }).sort({ date: -1, createdAt: -1 }).lean();
    return docs.map((d) => this.mapConsultation(d));
  }

  async findConsultationByAppointment(appointmentId: string): Promise<ConsultationRecord | null> {
    if (!mongoose.isValidObjectId(appointmentId)) return null;
    const doc = await MongoModels.Consultation.findOne({ appointmentId }).lean();
    return doc ? this.mapConsultation(doc) : null;
  }

  async saveConsultationAtomic(input: SaveConsultationInput): Promise<{
    consultation: ConsultationRecord;
    prescription: PrescriptionRecord | null;
    appointment: AppointmentRecord;
    payment: PaymentRecord | null;
  }> {
    const apt = await MongoModels.Appointment.findById(input.appointmentId);
    const pat = await MongoModels.Patient.findById(input.patientId);
    const doc = await MongoModels.User.findById(input.doctorId).lean();
    if (!apt || !pat || !doc) throw new Error('Appointment, patient, or doctor not found');

    const existing = await MongoModels.Consultation.findOne({ appointmentId: apt._id });
    const wasCompleted = existing?.status === 'COMPLETED';

    const consultationDoc = await MongoModels.Consultation.findOneAndUpdate(
      { appointmentId: apt._id },
      {
        $set: {
          patientId: pat._id,
          patientCode: pat.patientCode,
          patientName: pat.fullName,
          doctorId: doc._id,
          doctorName: doc.name,
          date: apt.date,
          symptoms: input.symptoms,
          observations: input.observations,
          diagnosis: input.diagnosis,
          treatmentPlan: input.treatmentPlan,
          medicines: input.medicines,
          followUpDate: input.followUpDate,
          doctorPrivateNotes: input.doctorPrivateNotes,
          consultationFee: input.consultationFee,
          status: input.status,
        },
      },
      { upsert: true, new: true }
    );

    const ts = new Date().toISOString();
    if (input.status === 'COMPLETED') {
      if (!apt.consultationStartedAt) apt.consultationStartedAt = ts;
      apt.consultationEndedAt = ts;
      const previouslyCompletedApt = apt.status === 'COMPLETED';
      apt.status = 'COMPLETED';
      await apt.save();
      if (!wasCompleted && !previouslyCompletedApt) {
        pat.totalVisits += 1;
        pat.lastVisit = apt.date;
        await pat.save();
      }
    } else if (['WAITING', 'CALLED', 'SENT_TO_DOCTOR'].includes(apt.status)) {
      apt.status = 'IN_CONSULTATION';
      if (!apt.consultationStartedAt) apt.consultationStartedAt = ts;
      await apt.save();
    }

    let prescription: PrescriptionRecord | null = null;
    if (input.status === 'COMPLETED') {
      const rxCount = await MongoModels.Prescription.countDocuments();
      const rxDoc = await MongoModels.Prescription.findOneAndUpdate(
        { consultationId: consultationDoc._id },
        {
          $setOnInsert: {
            prescriptionCode: `RX-${apt.date.replace(/-/g, '')}-${String(rxCount + 1).padStart(4, '0')}`,
          },
          $set: {
            appointmentId: apt._id,
            patientId: pat._id,
            patientCode: pat.patientCode,
            patientName: pat.fullName,
            patientAge: pat.age,
            patientGender: pat.gender,
            patientMobile: pat.mobile,
            doctorId: doc._id,
            doctorName: doc.name,
            doctorQualification: doc.qualification,
            doctorRegistrationNumber: doc.registrationNumber,
            date: apt.date,
            diagnosis: input.diagnosis || 'General Consultation',
            medicines: input.medicines,
            treatmentPlan: input.treatmentPlan,
            followUpDate: input.followUpDate,
          },
        },
        { upsert: true, new: true }
      ).lean();
      prescription = this.mapPrescription(rxDoc);
    }

    let payment: PaymentRecord | null = null;
    if (input.status === 'COMPLETED' && input.consultationFee > 0) {
      let payDoc = await MongoModels.Payment.findOne({ category: 'CONSULTATION', referenceId: String(consultationDoc._id) }).lean();
      if (!payDoc) {
        const payCount = await MongoModels.Payment.countDocuments();
        payDoc = (
          await MongoModels.Payment.create({
            receiptNumber: `RCP-${apt.date.replace(/-/g, '')}-${String(payCount + 1).padStart(4, '0')}`,
            category: 'CONSULTATION',
            referenceId: String(consultationDoc._id),
            patientId: pat._id,
            patientName: pat.fullName,
            amount: input.consultationFee,
            method: input.paymentMethod ?? 'CASH',
            status: input.paymentStatus ?? 'PAID',
            date: apt.date,
            notes: `Consultation fee for ${apt.appointmentCode}`,
            recordedByUserId: String(doc._id),
          })
        ).toObject();
      } else if (payDoc.status !== 'REFUNDED') {
        payDoc = await MongoModels.Payment.findByIdAndUpdate(
          payDoc._id,
          {
            $set: {
              amount: input.consultationFee,
              method: input.paymentMethod ?? payDoc.method,
              status: input.paymentStatus ?? payDoc.status,
            },
          },
          { new: true }
        ).lean();
      }
      payment = {
        id: toId(payDoc),
        receiptNumber: payDoc.receiptNumber,
        category: payDoc.category,
        referenceId: payDoc.referenceId,
        patientId: payDoc.patientId ? String(payDoc.patientId) : undefined,
        patientName: payDoc.patientName,
        amount: payDoc.amount,
        method: payDoc.method,
        status: payDoc.status,
        date: payDoc.date,
        notes: payDoc.notes,
        recordedByUserId: payDoc.recordedByUserId,
        createdAt: new Date(payDoc.createdAt).toISOString(),
        updatedAt: new Date(payDoc.updatedAt).toISOString(),
      };
    }

    return {
      consultation: this.mapConsultation(consultationDoc.toObject()),
      prescription,
      appointment: this.mapAppointment(apt.toObject()),
      payment,
    };
  }

  async listPrescriptions(filters?: { patientId?: string; search?: string }): Promise<PrescriptionRecord[]> {
    const query: Record<string, any> = {};
    if (filters?.patientId && mongoose.isValidObjectId(filters.patientId)) query.patientId = filters.patientId;
    if (filters?.search && filters.search.trim()) {
      const rx = new RegExp(escapeRegex(filters.search.trim()), 'i');
      query.$or = [{ patientName: rx }, { patientCode: rx }, { prescriptionCode: rx }, { diagnosis: rx }];
    }
    const docs = await MongoModels.Prescription.find(query).sort({ createdAt: -1 }).lean();
    return docs.map((d) => this.mapPrescription(d));
  }

  async findPrescriptionById(id: string): Promise<PrescriptionRecord | null> {
    if (!mongoose.isValidObjectId(id)) return null;
    const doc = await MongoModels.Prescription.findById(id).lean();
    return doc ? this.mapPrescription(doc) : null;
  }

  async listMedicines(search?: string): Promise<MedicineRecord[]> {
    const query: Record<string, any> = {};
    if (search && search.trim()) {
      const rx = new RegExp(escapeRegex(search.trim()), 'i');
      query.$or = [{ name: rx }, { genericName: rx }, { medicineCode: rx }, { batchNumber: rx }, { manufacturer: rx }];
    }
    const docs = await MongoModels.Medicine.find(query).sort({ name: 1 }).lean();
    return docs.map((d) => this.mapMedicine(d));
  }

  async findMedicineById(id: string): Promise<MedicineRecord | null> {
    if (!mongoose.isValidObjectId(id)) return null;
    const doc = await MongoModels.Medicine.findById(id).lean();
    return doc ? this.mapMedicine(doc) : null;
  }

  async createMedicine(input: CreateMedicineInput): Promise<MedicineRecord> {
    if (input.availableStock < 0) throw new Error('Stock cannot be negative');
    const count = await MongoModels.Medicine.countDocuments();
    const doc = await MongoModels.Medicine.create({
      ...input,
      medicineCode: `MED-${String(count + 1).padStart(4, '0')}`,
    });
    return this.mapMedicine(doc.toObject());
  }

  async updateMedicine(id: string, patch: Partial<Omit<MedicineRecord, 'id' | 'medicineCode' | 'createdAt'>>): Promise<MedicineRecord | null> {
    if (!mongoose.isValidObjectId(id)) return null;
    if (patch.availableStock !== undefined && patch.availableStock < 0) throw new Error('Stock cannot be negative');
    const doc = await MongoModels.Medicine.findByIdAndUpdate(id, { $set: patch }, { new: true }).lean();
    return doc ? this.mapMedicine(doc) : null;
  }

  async adjustStockAtomic(input: AdjustStockInput): Promise<{ medicine: MedicineRecord; transaction: InventoryTransactionRecord }> {
    if (input.quantity <= 0) throw new Error('Quantity must be greater than zero');
    const isInbound = input.type === 'STOCK_IN' || input.type === 'PURCHASE';
    const delta = isInbound ? input.quantity : -input.quantity;

    const filter: Record<string, any> = { _id: input.medicineId };
    if (!isInbound) filter.availableStock = { $gte: input.quantity };

    const existing = await MongoModels.Medicine.findById(input.medicineId).lean();
    if (!existing) throw new Error('Medicine not found');

    const updated = await MongoModels.Medicine.findOneAndUpdate(filter, { $inc: { availableStock: delta } }, { new: true }).lean();
    if (!updated) throw new Error(`Insufficient stock for ${existing.name}. Available: ${existing.availableStock}`);

    const unitCost = input.unitCost ?? (isInbound ? existing.purchasePrice : existing.sellingPrice);
    const txDoc = await MongoModels.InventoryTransaction.create({
      medicineId: existing._id,
      medicineName: existing.name,
      batchNumber: existing.batchNumber,
      type: input.type,
      quantity: input.quantity,
      previousStock: existing.availableStock,
      newStock: updated.availableStock,
      unitCost,
      totalAmount: Number((unitCost * input.quantity).toFixed(2)),
      notes: input.notes,
      performedByUserId: input.performedByUserId,
      performedByName: input.performedByName,
    });

    return {
      medicine: this.mapMedicine(updated),
      transaction: {
        id: toId(txDoc),
        medicineId: String(txDoc.medicineId),
        medicineName: txDoc.medicineName,
        batchNumber: txDoc.batchNumber,
        type: txDoc.type as InventoryTransactionRecord['type'],
        quantity: txDoc.quantity,
        previousStock: txDoc.previousStock,
        newStock: txDoc.newStock,
        unitCost: txDoc.unitCost,
        totalAmount: txDoc.totalAmount,
        referenceId: txDoc.referenceId ?? undefined,
        notes: txDoc.notes ?? undefined,
        performedByUserId: txDoc.performedByUserId,
        performedByName: txDoc.performedByName,
        createdAt: new Date(txDoc.createdAt).toISOString(),
      },
    };
  }

  async listInventoryTransactions(medicineId?: string): Promise<InventoryTransactionRecord[]> {
    const query = medicineId && mongoose.isValidObjectId(medicineId) ? { medicineId } : {};
    const docs = await MongoModels.InventoryTransaction.find(query).sort({ createdAt: -1 }).limit(200).lean();
    return docs.map((d) => ({
      id: toId(d),
      medicineId: String(d.medicineId),
      medicineName: d.medicineName,
      batchNumber: d.batchNumber,
      type: d.type as InventoryTransactionRecord['type'],
      quantity: d.quantity,
      previousStock: d.previousStock,
      newStock: d.newStock,
      unitCost: d.unitCost,
      totalAmount: d.totalAmount,
      referenceId: d.referenceId ?? undefined,
      notes: d.notes ?? undefined,
      performedByUserId: d.performedByUserId,
      performedByName: d.performedByName,
      createdAt: new Date(d.createdAt).toISOString(),
    }));
  }

  async recordPharmacySaleAtomic(input: RecordPharmacySaleInput): Promise<{
    sale: PharmacySaleRecord;
    medicine: MedicineRecord;
    payment: PaymentRecord;
  }> {
    if (input.quantity <= 0) throw new Error('Sale quantity must be at least 1');
    const med = await MongoModels.Medicine.findById(input.medicineId).lean();
    if (!med) throw new Error('Medicine not found');

    const updatedMed = await MongoModels.Medicine.findOneAndUpdate(
      { _id: input.medicineId, availableStock: { $gte: input.quantity } },
      { $inc: { availableStock: -input.quantity } },
      { new: true }
    ).lean();
    if (!updatedMed) throw new Error(`Insufficient stock for ${med.name}. Available: ${med.availableStock}`);

    let patientName: string | undefined;
    if (input.patientId && mongoose.isValidObjectId(input.patientId)) {
      const p = await MongoModels.Patient.findById(input.patientId).select('fullName').lean();
      if (p) patientName = p.fullName;
    }

    const saleDate = todayDateStr();
    const saleCount = await MongoModels.PharmacySale.countDocuments();
    const transactionId = `PHM-${saleDate.replace(/-/g, '')}-${String(saleCount + 1).padStart(4, '0')}`;
    const totalAmount = Number((med.sellingPrice * input.quantity).toFixed(2));

    const saleDoc = await MongoModels.PharmacySale.create({
      transactionId,
      medicineId: med._id,
      medicineName: med.name,
      patientId: input.patientId && mongoose.isValidObjectId(input.patientId) ? input.patientId : undefined,
      patientName,
      quantity: input.quantity,
      unitPrice: med.sellingPrice,
      totalAmount,
      paymentMethod: input.paymentMethod,
      saleDate,
      soldByUserId: input.soldByUserId,
    });

    await MongoModels.InventoryTransaction.create({
      medicineId: med._id,
      medicineName: med.name,
      batchNumber: med.batchNumber,
      type: 'SALE',
      quantity: input.quantity,
      previousStock: med.availableStock,
      newStock: updatedMed.availableStock,
      unitCost: med.sellingPrice,
      totalAmount,
      referenceId: transactionId,
      notes: `Pharmacy sale ${transactionId}`,
      performedByUserId: input.soldByUserId,
      performedByName: input.soldByName,
    });

    const payCount = await MongoModels.Payment.countDocuments();
    const payDoc = await MongoModels.Payment.create({
      receiptNumber: `RCP-${saleDate.replace(/-/g, '')}-${String(payCount + 1).padStart(4, '0')}`,
      category: 'PHARMACY',
      referenceId: String(saleDoc._id),
      patientId: input.patientId && mongoose.isValidObjectId(input.patientId) ? input.patientId : undefined,
      patientName,
      amount: totalAmount,
      method: input.paymentMethod,
      status: 'PAID',
      date: saleDate,
      notes: `Pharmacy sale: ${med.name} x${input.quantity}`,
      recordedByUserId: input.soldByUserId,
    });

    return {
      sale: {
        id: toId(saleDoc),
        transactionId: saleDoc.transactionId,
        medicineId: String(saleDoc.medicineId),
        medicineName: saleDoc.medicineName,
        patientId: saleDoc.patientId ? String(saleDoc.patientId) : undefined,
        patientName: saleDoc.patientName ?? undefined,
        quantity: saleDoc.quantity,
        unitPrice: saleDoc.unitPrice,
        totalAmount: saleDoc.totalAmount,
        paymentMethod: saleDoc.paymentMethod as PaymentMethod,
        saleDate: saleDoc.saleDate,
        soldByUserId: saleDoc.soldByUserId,
        createdAt: new Date(saleDoc.createdAt).toISOString(),
      },
      medicine: this.mapMedicine(updatedMed),
      payment: {
        id: toId(payDoc),
        receiptNumber: payDoc.receiptNumber,
        category: payDoc.category as PaymentCategory,
        referenceId: payDoc.referenceId,
        patientId: payDoc.patientId ? String(payDoc.patientId) : undefined,
        patientName: payDoc.patientName ?? undefined,
        amount: payDoc.amount,
        method: payDoc.method as PaymentMethod,
        status: payDoc.status as PaymentStatus,
        date: payDoc.date,
        notes: payDoc.notes ?? undefined,
        recordedByUserId: payDoc.recordedByUserId,
        createdAt: new Date(payDoc.createdAt).toISOString(),
        updatedAt: new Date(payDoc.updatedAt).toISOString(),
      },
    };
  }

  async listPharmacySales(fromDate?: string, toDate?: string): Promise<PharmacySaleRecord[]> {
    const query: Record<string, any> = {};
    if (fromDate || toDate) {
      query.saleDate = {};
      if (fromDate) query.saleDate.$gte = fromDate;
      if (toDate) query.saleDate.$lte = toDate;
    }
    const docs = await MongoModels.PharmacySale.find(query).sort({ createdAt: -1 }).lean();
    return docs.map((d) => ({
      id: toId(d),
      transactionId: d.transactionId,
      medicineId: String(d.medicineId),
      medicineName: d.medicineName,
      patientId: d.patientId ? String(d.patientId) : undefined,
      patientName: d.patientName ?? undefined,
      quantity: d.quantity,
      unitPrice: d.unitPrice,
      totalAmount: d.totalAmount,
      paymentMethod: d.paymentMethod as PaymentMethod,
      saleDate: d.saleDate,
      soldByUserId: d.soldByUserId,
      createdAt: new Date(d.createdAt).toISOString(),
    }));
  }

  async listPayments(filters?: {
    fromDate?: string;
    toDate?: string;
    category?: PaymentCategory;
    status?: PaymentStatus;
  }): Promise<PaymentRecord[]> {
    const query: Record<string, any> = {};
    if (filters?.fromDate || filters?.toDate) {
      query.date = {};
      if (filters.fromDate) query.date.$gte = filters.fromDate;
      if (filters.toDate) query.date.$lte = filters.toDate;
    }
    if (filters?.category) query.category = filters.category;
    if (filters?.status) query.status = filters.status;
    const docs = await MongoModels.Payment.find(query).sort({ date: -1, createdAt: -1 }).lean();
    return docs.map((d) => ({
      id: toId(d),
      receiptNumber: d.receiptNumber,
      category: d.category as PaymentCategory,
      referenceId: d.referenceId,
      patientId: d.patientId ? String(d.patientId) : undefined,
      patientName: d.patientName ?? undefined,
      amount: d.amount,
      method: d.method as PaymentMethod,
      status: d.status as PaymentStatus,
      date: d.date,
      notes: d.notes ?? undefined,
      recordedByUserId: d.recordedByUserId,
      createdAt: new Date(d.createdAt).toISOString(),
      updatedAt: new Date(d.updatedAt).toISOString(),
    }));
  }

  async updatePaymentStatus(id: string, status: PaymentStatus, method?: PaymentMethod): Promise<PaymentRecord | null> {
    if (!mongoose.isValidObjectId(id)) return null;
    const patch: Record<string, any> = { status };
    if (method) patch.method = method;
    const doc = await MongoModels.Payment.findByIdAndUpdate(id, { $set: patch }, { new: true }).lean();
    if (!doc) return null;
    return {
      id: toId(doc),
      receiptNumber: doc.receiptNumber,
      category: doc.category as PaymentCategory,
      referenceId: doc.referenceId,
      patientId: doc.patientId ? String(doc.patientId) : undefined,
      patientName: doc.patientName ?? undefined,
      amount: doc.amount,
      method: doc.method as PaymentMethod,
      status: doc.status as PaymentStatus,
      date: doc.date,
      notes: doc.notes ?? undefined,
      recordedByUserId: doc.recordedByUserId,
      createdAt: new Date(doc.createdAt).toISOString(),
      updatedAt: new Date(doc.updatedAt).toISOString(),
    };
  }

  async findWhatsAppMessageByWamid(wamid: string): Promise<WhatsAppMessageRecord | null> {
    const d = await MongoModels.WhatsAppMessage.findOne({ wamid }).lean();
    if (!d) return null;
    return {
      id: toId(d),
      wamid: d.wamid,
      fromPhone: d.fromPhone,
      toPhone: d.toPhone,
      direction: d.direction,
      messageText: d.messageText,
      deliveryStatus: d.deliveryStatus,
      patientId: d.patientId,
      appointmentId: d.appointmentId,
      aiIntent: d.aiIntent,
      errorMessage: d.errorMessage,
      createdAt: new Date(d.createdAt).toISOString(),
      updatedAt: new Date(d.updatedAt).toISOString(),
    };
  }

  async createWhatsAppMessage(
    input: Omit<WhatsAppMessageRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<WhatsAppMessageRecord> {
    const d = await MongoModels.WhatsAppMessage.create(input);
    return {
      id: toId(d),
      wamid: d.wamid,
      fromPhone: d.fromPhone,
      toPhone: d.toPhone,
      direction: d.direction,
      messageText: d.messageText,
      deliveryStatus: d.deliveryStatus,
      patientId: d.patientId ?? undefined,
      appointmentId: d.appointmentId ?? undefined,
      aiIntent: d.aiIntent ?? undefined,
      errorMessage: d.errorMessage ?? undefined,
      createdAt: new Date(d.createdAt).toISOString(),
      updatedAt: new Date(d.updatedAt).toISOString(),
    };
  }

  async updateWhatsAppDeliveryStatus(
    wamid: string,
    status: WhatsAppMessageRecord['deliveryStatus'],
    errorMessage?: string
  ): Promise<void> {
    const patch: Record<string, any> = { deliveryStatus: status };
    if (errorMessage) patch.errorMessage = errorMessage;
    await MongoModels.WhatsAppMessage.updateOne({ wamid }, { $set: patch });
  }

  async listWhatsAppMessages(limit = 100): Promise<WhatsAppMessageRecord[]> {
    const docs = await MongoModels.WhatsAppMessage.find().sort({ createdAt: -1 }).limit(limit).lean();
    return docs.map((d) => ({
      id: toId(d),
      wamid: d.wamid,
      fromPhone: d.fromPhone,
      toPhone: d.toPhone,
      direction: d.direction,
      messageText: d.messageText,
      deliveryStatus: d.deliveryStatus,
      patientId: d.patientId,
      appointmentId: d.appointmentId,
      aiIntent: d.aiIntent,
      errorMessage: d.errorMessage,
      createdAt: new Date(d.createdAt).toISOString(),
      updatedAt: new Date(d.updatedAt).toISOString(),
    }));
  }

  async getRecentWhatsAppConversation(phone: string, limit = 10): Promise<WhatsAppMessageRecord[]> {
    const docs = await MongoModels.WhatsAppMessage.find({ $or: [{ fromPhone: phone }, { toPhone: phone }] })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    return docs
      .map((d) => ({
        id: toId(d),
        wamid: d.wamid,
        fromPhone: d.fromPhone,
        toPhone: d.toPhone,
        direction: d.direction,
        messageText: d.messageText,
        deliveryStatus: d.deliveryStatus,
        patientId: d.patientId,
        appointmentId: d.appointmentId,
        aiIntent: d.aiIntent,
        errorMessage: d.errorMessage,
        createdAt: new Date(d.createdAt).toISOString(),
        updatedAt: new Date(d.updatedAt).toISOString(),
      }))
      .reverse();
  }

  async createNotification(input: CreateNotificationInput): Promise<NotificationRecord> {
    const doc = await MongoModels.Notification.create({
      ...input,
      acknowledged: false,
      read: false,
    });
    return this.mapNotification(doc.toObject());
  }

  async listNotifications(role: UserRole, onlyUnread = false): Promise<NotificationRecord[]> {
    const query: Record<string, any> = { targetRole: { $in: [role, 'ALL'] } };
    if (onlyUnread) query.read = false;
    const docs = await MongoModels.Notification.find(query).sort({ createdAt: -1 }).limit(80).lean();
    return docs.map((d) => this.mapNotification(d));
  }

  async listUnacknowledgedArrivals(): Promise<NotificationRecord[]> {
    const docs = await MongoModels.Notification.find({
      targetRole: 'DOCTOR',
      type: 'PATIENT_SENT_TO_DOCTOR',
      acknowledged: false,
    })
      .sort({ createdAt: -1 })
      .lean();
    return docs.map((d) => this.mapNotification(d));
  }

  async acknowledgeNotification(id: string): Promise<NotificationRecord | null> {
    if (!mongoose.isValidObjectId(id)) return null;
    const doc = await MongoModels.Notification.findByIdAndUpdate(
      id,
      { $set: { acknowledged: true, acknowledgedAt: new Date().toISOString(), read: true } },
      { new: true }
    ).lean();
    return doc ? this.mapNotification(doc) : null;
  }

  async markAllNotificationsRead(role: UserRole): Promise<void> {
    await MongoModels.Notification.updateMany({ targetRole: { $in: [role, 'ALL'] } }, { $set: { read: true } });
  }

  async createAuditLog(input: Omit<AuditLogRecord, 'id' | 'createdAt'>): Promise<AuditLogRecord> {
    const doc = await MongoModels.AuditLog.create(input);
    return {
      id: toId(doc),
      userId: doc.userId ?? undefined,
      userName: doc.userName ?? undefined,
      userRole: (doc.userRole as AuditLogRecord['userRole']) ?? undefined,
      action: doc.action,
      entityType: doc.entityType,
      entityId: doc.entityId ?? undefined,
      details: doc.details,
      ipAddress: doc.ipAddress ?? undefined,
      createdAt: new Date(doc.createdAt).toISOString(),
    };
  }

  async listAuditLogs(limit = 100): Promise<AuditLogRecord[]> {
    const docs = await MongoModels.AuditLog.find().sort({ createdAt: -1 }).limit(limit).lean();
    return docs.map((d) => ({
      id: toId(d),
      userId: d.userId,
      userName: d.userName,
      userRole: d.userRole as AuditLogRecord['userRole'],
      action: d.action,
      entityType: d.entityType,
      entityId: d.entityId,
      details: d.details,
      ipAddress: d.ipAddress,
      createdAt: new Date(d.createdAt).toISOString(),
    }));
  }
}
