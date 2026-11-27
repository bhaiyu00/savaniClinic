import mongoose, { Schema } from 'mongoose';

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['DOCTOR', 'RECEPTIONIST'], required: true, index: true },
    active: { type: Boolean, default: true },
    specialization: { type: String },
    qualification: { type: String },
    registrationNumber: { type: String },
    phone: { type: String },
  },
  { timestamps: true, collection: 'users' }
);

const patientSchema = new Schema(
  {
    patientCode: { type: String, required: true, unique: true, index: true },
    fullName: { type: String, required: true, trim: true, index: true },
    mobile: { type: String, required: true, unique: true, trim: true, index: true },
    age: { type: Number, required: true },
    dateOfBirth: { type: String },
    gender: { type: String, enum: ['MALE', 'FEMALE', 'OTHER'], required: true },
    address: { type: String, default: '' },
    category: {
      type: String,
      enum: ['GENERAL', 'REGULAR', 'SENIOR_CITIZEN', 'PEDIATRIC', 'PRIORITY'],
      default: 'GENERAL',
    },
    registrationDate: { type: String, required: true },
    lastVisit: { type: String },
    totalVisits: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'patients' }
);

const appointmentSchema = new Schema(
  {
    appointmentCode: { type: String, required: true, unique: true, index: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    patientCode: { type: String, required: true },
    patientName: { type: String, required: true },
    patientMobile: { type: String, required: true },
    doctorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    doctorName: { type: String, required: true },
    date: { type: String, required: true, index: true },
    timeSlot: { type: String, required: true },
    tokenNumber: { type: Number, required: true },
    tokenDisplay: { type: String, required: true },
    bookingSource: { type: String, enum: ['WHATSAPP', 'WALK_IN', 'RECEPTIONIST'], required: true, index: true },
    appointmentType: { type: String, enum: ['NEW_CONSULTATION', 'FOLLOW_UP', 'EMERGENCY', 'CHECKUP'], required: true },
    status: {
      type: String,
      enum: ['WAITING', 'CALLED', 'SENT_TO_DOCTOR', 'IN_CONSULTATION', 'COMPLETED', 'CANCELLED', 'NO_SHOW'],
      default: 'WAITING',
      index: true,
    },
    notes: { type: String },
    sentToDoctorAt: { type: String },
    sentByReceptionistId: { type: String },
    sentByReceptionistName: { type: String },
    calledAt: { type: String },
    consultationStartedAt: { type: String },
    consultationEndedAt: { type: String },
    arrivedAt: { type: String },
    createdByUserId: { type: String },
  },
  { timestamps: true, collection: 'appointments' }
);
appointmentSchema.index({ date: 1, tokenNumber: 1 }, { unique: true });
appointmentSchema.index(
  { doctorId: 1, date: 1, timeSlot: 1 },
  { unique: true, partialFilterExpression: { status: { $nin: ['CANCELLED', 'NO_SHOW'] } } }
);

const queueCounterSchema = new Schema(
  {
    date: { type: String, required: true, unique: true },
    lastTokenNumber: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'queues' }
);

const prescribedMedSchema = new Schema(
  {
    medicineId: { type: String },
    medicineName: { type: String, required: true },
    dosage: { type: String, required: true },
    frequency: { type: String, required: true },
    duration: { type: String, required: true },
    instructions: { type: String },
  },
  { _id: false }
);

const consultationSchema = new Schema(
  {
    appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true, unique: true, index: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    patientCode: { type: String, required: true },
    patientName: { type: String, required: true },
    doctorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    doctorName: { type: String, required: true },
    date: { type: String, required: true, index: true },
    symptoms: { type: String, default: '' },
    observations: { type: String, default: '' },
    diagnosis: { type: String, default: '' },
    treatmentPlan: { type: String, default: '' },
    medicines: { type: [prescribedMedSchema], default: [] },
    followUpDate: { type: String },
    doctorPrivateNotes: { type: String, default: '' },
    consultationFee: { type: Number, default: 0 },
    status: { type: String, enum: ['DRAFT', 'COMPLETED'], default: 'DRAFT' },
  },
  { timestamps: true, collection: 'consultations' }
);

const prescriptionSchema = new Schema(
  {
    prescriptionCode: { type: String, required: true, unique: true, index: true },
    consultationId: { type: Schema.Types.ObjectId, ref: 'Consultation', required: true, unique: true },
    appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    patientCode: { type: String, required: true },
    patientName: { type: String, required: true },
    patientAge: { type: Number, required: true },
    patientGender: { type: String, required: true },
    patientMobile: { type: String, required: true },
    doctorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    doctorName: { type: String, required: true },
    doctorQualification: { type: String },
    doctorRegistrationNumber: { type: String },
    date: { type: String, required: true, index: true },
    diagnosis: { type: String, required: true },
    medicines: { type: [prescribedMedSchema], default: [] },
    treatmentPlan: { type: String, default: '' },
    followUpDate: { type: String },
  },
  { timestamps: true, collection: 'prescriptions' }
);

const medicineSchema = new Schema(
  {
    medicineCode: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true, index: true },
    genericName: { type: String },
    manufacturer: { type: String, required: true },
    batchNumber: { type: String, required: true },
    purchasePrice: { type: Number, required: true, min: 0 },
    sellingPrice: { type: Number, required: true, min: 0 },
    availableStock: { type: Number, required: true, min: 0 },
    minimumStock: { type: Number, required: true, min: 0 },
    expiryDate: { type: String, required: true, index: true },
    supplierName: { type: String, required: true },
    supplierContact: { type: String },
    unit: { type: String, default: 'Tablets' },
  },
  { timestamps: true, collection: 'medicines' }
);

const inventoryTxSchema = new Schema(
  {
    medicineId: { type: Schema.Types.ObjectId, ref: 'Medicine', required: true, index: true },
    medicineName: { type: String, required: true },
    batchNumber: { type: String, required: true },
    type: { type: String, enum: ['STOCK_IN', 'STOCK_OUT', 'PURCHASE', 'SALE', 'ADJUSTMENT', 'EXPIRED'], required: true },
    quantity: { type: Number, required: true },
    previousStock: { type: Number, required: true },
    newStock: { type: Number, required: true },
    unitCost: { type: Number, required: true },
    totalAmount: { type: Number, required: true },
    referenceId: { type: String },
    notes: { type: String },
    performedByUserId: { type: String, required: true },
    performedByName: { type: String, required: true },
  },
  { timestamps: true, collection: 'inventory_transactions' }
);

const pharmacySaleSchema = new Schema(
  {
    transactionId: { type: String, required: true, unique: true, index: true },
    medicineId: { type: Schema.Types.ObjectId, ref: 'Medicine', required: true, index: true },
    medicineName: { type: String, required: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient' },
    patientName: { type: String },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    paymentMethod: { type: String, enum: ['CASH', 'UPI', 'CARD', 'NET_BANKING'], required: true },
    saleDate: { type: String, required: true, index: true },
    soldByUserId: { type: String, required: true },
  },
  { timestamps: true, collection: 'pharmacy_sales' }
);

const paymentSchema = new Schema(
  {
    receiptNumber: { type: String, required: true, unique: true, index: true },
    category: { type: String, enum: ['CONSULTATION', 'PHARMACY'], required: true, index: true },
    referenceId: { type: String, required: true, index: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient' },
    patientName: { type: String },
    amount: { type: Number, required: true, min: 0 },
    method: { type: String, enum: ['CASH', 'UPI', 'CARD', 'NET_BANKING'], required: true },
    status: { type: String, enum: ['PAID', 'PENDING', 'REFUNDED'], default: 'PAID', index: true },
    date: { type: String, required: true, index: true },
    notes: { type: String },
    recordedByUserId: { type: String, required: true },
  },
  { timestamps: true, collection: 'payments' }
);

const whatsappMsgSchema = new Schema(
  {
    wamid: { type: String, required: true, unique: true, index: true },
    fromPhone: { type: String, required: true, index: true },
    toPhone: { type: String, required: true },
    direction: { type: String, enum: ['INBOUND', 'OUTBOUND'], required: true },
    messageText: { type: String, required: true },
    deliveryStatus: { type: String, enum: ['RECEIVED', 'SENT', 'DELIVERED', 'READ', 'FAILED'], default: 'RECEIVED' },
    patientId: { type: String },
    appointmentId: { type: String },
    aiIntent: { type: String },
    errorMessage: { type: String },
  },
  { timestamps: true, collection: 'whatsapp_messages' }
);

const notificationSchema = new Schema(
  {
    targetRole: { type: String, enum: ['DOCTOR', 'RECEPTIONIST', 'ALL'], required: true, index: true },
    type: { type: String, required: true, index: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    appointmentId: { type: String, index: true },
    patientId: { type: String },
    patientCode: { type: String },
    patientName: { type: String },
    patientMobile: { type: String },
    tokenDisplay: { type: String },
    appointmentTime: { type: String },
    bookingSource: { type: String },
    sentAt: { type: String },
    sentByName: { type: String },
    acknowledged: { type: Boolean, default: false, index: true },
    acknowledgedAt: { type: String },
    read: { type: Boolean, default: false, index: true },
  },
  { timestamps: true, collection: 'notifications' }
);

const auditLogSchema = new Schema(
  {
    userId: { type: String },
    userName: { type: String },
    userRole: { type: String },
    action: { type: String, required: true, index: true },
    entityType: { type: String, required: true },
    entityId: { type: String },
    details: { type: String, required: true },
    ipAddress: { type: String },
  },
  { timestamps: true, collection: 'audit_logs' }
);

const clinicSettingsSchema = new Schema(
  {
    singletonKey: { type: String, default: 'SAVANI_CLINIC_SETTINGS', unique: true },
    clinicName: { type: String, default: 'Savani Clinic' },
    clinicAddress: { type: String, default: '204 Health Arcade, CG Road, Ahmedabad 380009' },
    clinicPhone: { type: String, default: '+91 98250 11223' },
    clinicEmail: { type: String, default: 'care@savaniclinic.com' },
    doctorDisplayName: { type: String, default: 'Dr. Savani' },
    doctorQualification: { type: String, default: 'MBBS, MD (General Medicine)' },
    doctorRegistrationNumber: { type: String, default: 'G-24819' },
    morningStart: { type: String, default: '09:00' },
    morningEnd: { type: String, default: '13:00' },
    eveningStart: { type: String, default: '16:30' },
    eveningEnd: { type: String, default: '20:30' },
    workingDays: { type: [Number], default: [1, 2, 3, 4, 5, 6] },
    slotDurationMinutes: { type: Number, default: 15 },
    dailyCapacity: { type: Number, default: 60 },
    tokenPrefix: { type: String, default: 'SC' },
    defaultConsultationFee: { type: Number, default: 500 },
    lowStockThresholdDefault: { type: Number, default: 15 },
    expiryWarningDays: { type: Number, default: 60 },
    whatsappAutoReplyEnabled: { type: Boolean, default: true },
    whatsappReminderEnabled: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'clinic_settings' }
);

export const MongoModels = {
  User: mongoose.models.User || mongoose.model('User', userSchema),
  Patient: mongoose.models.Patient || mongoose.model('Patient', patientSchema),
  Appointment: mongoose.models.Appointment || mongoose.model('Appointment', appointmentSchema),
  QueueCounter: mongoose.models.QueueCounter || mongoose.model('QueueCounter', queueCounterSchema),
  Consultation: mongoose.models.Consultation || mongoose.model('Consultation', consultationSchema),
  Prescription: mongoose.models.Prescription || mongoose.model('Prescription', prescriptionSchema),
  Medicine: mongoose.models.Medicine || mongoose.model('Medicine', medicineSchema),
  InventoryTransaction: mongoose.models.InventoryTransaction || mongoose.model('InventoryTransaction', inventoryTxSchema),
  PharmacySale: mongoose.models.PharmacySale || mongoose.model('PharmacySale', pharmacySaleSchema),
  Payment: mongoose.models.Payment || mongoose.model('Payment', paymentSchema),
  WhatsAppMessage: mongoose.models.WhatsAppMessage || mongoose.model('WhatsAppMessage', whatsappMsgSchema),
  Notification: mongoose.models.Notification || mongoose.model('Notification', notificationSchema),
  AuditLog: mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema),
  ClinicSettings: mongoose.models.ClinicSettings || mongoose.model('ClinicSettings', clinicSettingsSchema),
};
