import { z } from 'zod';
import { generateAvailableSlotsForDate, getClinicStore } from './db/index';
import {
  emitAppointmentUpdated,
  emitNewAppointment,
  emitNotificationAcknowledged,
  emitNotificationCreated,
  emitPatientDeleted,
  emitPatientRegistered,
  emitPatientSentToDoctor,
  emitWhatsAppMessageReceived,
} from './realtime/socket';
import {
  cleanEnvSecret,
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifyWhatsAppSignature,
} from './utils/crypto';
import {
  authCookie,
  enforceApiRateLimits,
  ensureClinicStore,
  json,
  readJson,
  runApi,
  text,
  type ApiContext,
  type ApiAction,
} from './nextApi';
import {
  isWhatsAppConfigured,
  processInboundWhatsAppMessage,
  sendWhatsAppCloudMessage,
} from './services/whatsapp';
import type { AppointmentStatus, BookingSource, NotificationType, PatientCategory, UserRole } from '../shared/types';

const authRoles = ['DOCTOR', 'RECEPTIONIST'] as const;
const doctorRole = ['DOCTOR'] as const;
const appointmentSchema = z.object({
  patientId: z.string().optional(),
  newPatient: z.object({
    fullName: z.string().min(2).max(120),
    mobile: z.string().min(7).max(20),
    age: z.coerce.number().int().min(0).max(130),
    gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
    address: z.string().max(300).default(''),
    category: z.enum(['GENERAL', 'REGULAR', 'SENIOR_CITIZEN', 'PEDIATRIC', 'PRIORITY']).optional(),
  }).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeSlot: z.string().regex(/^\d{2}:\d{2}$/),
  bookingSource: z.enum(['WHATSAPP', 'WALK_IN', 'RECEPTIONIST']).default('WALK_IN'),
  appointmentType: z.enum(['NEW_CONSULTATION', 'FOLLOW_UP', 'EMERGENCY', 'CHECKUP']).default('NEW_CONSULTATION'),
  notes: z.string().max(500).optional(),
});
const patientSchema = z.object({
  fullName: z.string().min(2).max(120),
  mobile: z.string().min(7).max(20),
  age: z.coerce.number().int().min(0).max(130),
  dateOfBirth: z.string().optional(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
  address: z.string().max(300).default(''),
  category: z.enum(['GENERAL', 'REGULAR', 'SENIOR_CITIZEN', 'PEDIATRIC', 'PRIORITY']).optional(),
});
const statusSchema = z.object({
  status: z.enum(['WAITING', 'CALLED', 'SENT_TO_DOCTOR', 'IN_CONSULTATION', 'COMPLETED', 'CANCELLED', 'NO_SHOW']),
});
const rescheduleSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeSlot: z.string().regex(/^\d{2}:\d{2}$/),
});
const prescribedMedSchema = z.object({
  medicineId: z.string().optional(),
  medicineName: z.string().min(1),
  dosage: z.string().min(1),
  frequency: z.string().min(1),
  duration: z.string().min(1),
  instructions: z.string().optional(),
});
const consultationSchema = z.object({
  appointmentId: z.string().min(1),
  patientId: z.string().min(1),
  symptoms: z.string().default(''),
  observations: z.string().default(''),
  diagnosis: z.string().default(''),
  treatmentPlan: z.string().default(''),
  medicines: z.array(prescribedMedSchema).default([]),
  followUpDate: z.string().optional(),
  doctorPrivateNotes: z.string().default(''),
  consultationFee: z.coerce.number().min(0).default(500),
  status: z.enum(['DRAFT', 'COMPLETED']),
  paymentMethod: z.enum(['CASH', 'UPI', 'CARD', 'NET_BANKING']).default('CASH'),
  paymentStatus: z.enum(['PAID', 'PENDING']).default('PAID'),
});
const medicineSchema = z.object({
  name: z.string().min(2).max(150),
  genericName: z.string().max(150).optional(),
  manufacturer: z.string().min(1).max(120),
  batchNumber: z.string().min(1).max(80),
  purchasePrice: z.coerce.number().min(0),
  sellingPrice: z.coerce.number().min(0),
  availableStock: z.coerce.number().int().min(0),
  minimumStock: z.coerce.number().int().min(0),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  supplierName: z.string().min(1).max(120),
  supplierContact: z.string().max(60).optional(),
  unit: z.string().min(1).max(40).default('Tablets'),
});
const settingsSchema = z.object({
  clinicName: z.string().min(2).max(120).optional(),
  clinicAddress: z.string().min(2).max(300).optional(),
  clinicPhone: z.string().min(5).max(40).optional(),
  clinicEmail: z.string().email().optional(),
  doctorDisplayName: z.string().min(2).max(100).optional(),
  doctorQualification: z.string().max(150).optional(),
  doctorRegistrationNumber: z.string().max(60).optional(),
  morningStart: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  morningEnd: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  eveningStart: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  eveningEnd: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  workingDays: z.array(z.number().int().min(0).max(6)).optional(),
  slotDurationMinutes: z.coerce.number().int().min(5).max(120).optional(),
  dailyCapacity: z.coerce.number().int().min(1).max(300).optional(),
  tokenPrefix: z.string().min(1).max(6).optional(),
  defaultConsultationFee: z.coerce.number().min(0).optional(),
  lowStockThresholdDefault: z.coerce.number().int().min(1).optional(),
  expiryWarningDays: z.coerce.number().int().min(1).max(365).optional(),
  whatsappAutoReplyEnabled: z.boolean().optional(),
  whatsappReminderEnabled: z.boolean().optional(),
});

function firstIssue(result: any, fallback: string): string {
  return result.error.issues[0]?.message || fallback;
}

async function body(context: ApiContext): Promise<any> {
  return readJson(context.request);
}

function run(
  request: Request,
  action: ApiAction,
  roles: readonly ('DOCTOR' | 'RECEPTIONIST')[] = authRoles,
): Promise<Response> {
  return runApi(request, action, { authenticated: true, roles: [...roles] });
}

function authenticated(request: Request, action: ApiAction): Promise<Response> {
  return runApi(request, action, { authenticated: true });
}

function publicRoute(request: Request, action: ApiAction): Promise<Response> {
  return runApi(request, action);
}

export async function dispatchApi(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const limited = enforceApiRateLimits(request);
  if (limited) return limited;
  const parts = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] !== 'api') return json({ error: 'API endpoint not found' }, 404);
  const route = parts.slice(1);
  const key = route.join('/');
  const method = request.method.toUpperCase() === 'HEAD' ? 'GET' : request.method.toUpperCase();

  if (method === 'GET' && url.pathname.replace(/\/+$/, '') === '/api/health') {
    return json({ ok: true, service: 'savani-clinic' });
  }
  if (key === 'auth/bootstrap-status' && method === 'GET') return authBootstrapStatus(request);
  if (key === 'auth/bootstrap' && method === 'POST') return authBootstrap(request);
  if (key === 'auth/login' && method === 'POST') return authLogin(request);
  if (key === 'auth/logout' && method === 'POST') return authLogout(request);
  if (key === 'auth/me' && method === 'GET') return authMe(request);
  if (key === 'patients' && method === 'GET') return patientsList(request);
  if (key === 'patients' && method === 'POST') return patientsCreate(request);
  if (route[0] === 'patients' && route[1] === 'merge' && method === 'POST') return patientsMerge(request);
  if (route[0] === 'patients' && route[1] === 'lookup-mobile' && route.length === 3 && method === 'GET') return patientLookup(request, route[2]);
  if (route[0] === 'patients' && route.length === 2 && method === 'GET') return patientGet(request, route[1]);
  if (route[0] === 'patients' && route.length === 2 && method === 'PATCH') return patientUpdate(request, route[1]);
  if (route[0] === 'patients' && route.length === 2 && method === 'DELETE') return patientDelete(request, route[1]);
  if (key === 'appointments' && method === 'GET') return appointmentsList(request);
  if (key === 'appointments' && method === 'POST') return appointmentsCreate(request);
  if (key === 'appointments/slots' && method === 'GET') return appointmentsSlots(request);
  if (key === 'appointments/stats' && method === 'GET') return appointmentsStats(request);
  if (route[0] === 'appointments' && route.length === 3 && route[2] === 'send-to-doctor' && method === 'POST') return appointmentSend(request, route[1]);
  if (route[0] === 'appointments' && route.length === 3 && route[2] === 'status' && method === 'PATCH') return appointmentStatus(request, route[1]);
  if (route[0] === 'appointments' && route.length === 3 && route[2] === 'reschedule' && method === 'PATCH') return appointmentReschedule(request, route[1]);
  if (route[0] === 'consultations' && route[1] === 'appointment' && route.length === 3 && method === 'GET') return consultationGet(request, route[2]);
  if (key === 'consultations' && method === 'POST') return consultationSave(request);
  if (key === 'prescriptions' && method === 'GET') return prescriptionsList(request);
  if (route[0] === 'prescriptions' && route.length === 2 && method === 'GET') return prescriptionGet(request, route[1]);
  if (key === 'pharmacy/medicines' && method === 'GET') return medicinesList(request);
  if (key === 'pharmacy/medicines' && method === 'POST') return medicineCreate(request);
  if (route[0] === 'pharmacy' && route[1] === 'medicines' && route.length === 3 && method === 'PATCH') return medicineUpdate(request, route[2]);
  if (route[0] === 'pharmacy' && route.length === 4 && route[1] === 'medicines' && route[3] === 'stock' && method === 'POST') return medicineStock(request, route[2]);
  if (key === 'pharmacy/transactions' && method === 'GET') return pharmacyTransactions(request);
  if (key === 'pharmacy/sales' && method === 'GET') return pharmacySales(request);
  if (key === 'pharmacy/sales' && method === 'POST') return pharmacySale(request);
  if (key === 'analytics/financial' && method === 'GET') return analyticsFinancial(request);
  if (key === 'analytics/whatsapp' && method === 'GET') return analyticsWhatsapp(request);
  if (route[0] === 'analytics' && route[1] === 'payments' && route.length === 3 && method === 'PATCH') return paymentUpdate(request, route[2]);
  if (key === 'notifications' && method === 'GET') return notificationsList(request);
  if (key === 'notifications/mark-read' && method === 'POST') return notificationsMarkRead(request);
  if (route[0] === 'notifications' && route.length === 3 && route[2] === 'acknowledge' && method === 'POST') return notificationAcknowledge(request, route[1]);
  if (key === 'settings/public-clinic-info' && method === 'GET') return publicClinicInfo(request);
  if (key === 'settings' && method === 'GET') return settingsGet(request);
  if (key === 'settings' && method === 'PATCH') return settingsUpdate(request);
  if (key === 'settings/staff' && method === 'GET') return staffList(request);
  if (key === 'settings/staff' && method === 'POST') return staffCreate(request);
  if (route[0] === 'settings' && route.length === 4 && route[1] === 'staff' && route[3] === 'toggle-active' && method === 'PATCH') return staffToggle(request, route[2]);
  if (route[0] === 'settings' && route.length === 4 && route[1] === 'staff' && route[3] === 'reset-password' && method === 'POST') return staffResetPassword(request, route[2]);
  if (key === 'settings/audit-logs' && method === 'GET') return auditLogs(request);
  if (key === 'settings/seed-sample-data' && method === 'POST') return seedSampleData(request);
  if (key === 'whatsapp/webhook' && method === 'GET') return whatsappWebhookVerify(request);
  if (key === 'whatsapp/webhook' && method === 'POST') return whatsappWebhookReceive(request);
  if (key === 'whatsapp/status' && method === 'GET') return whatsappStatus(request);
  if (key === 'whatsapp/messages' && method === 'GET') return whatsappMessages(request);
  if (route[0] === 'whatsapp' && route[1] === 'send-reminder' && route.length === 3 && method === 'POST') return whatsappReminder(request, route[2]);
  return json({ error: 'API endpoint not found' }, 404);
}

async function authBootstrapStatus(request: Request): Promise<Response> {
  return publicRoute(request, async () => json({ initialized: (await getClinicStore().countUsers()) > 0 }));
}

async function authBootstrap(request: Request): Promise<Response> {
  return publicRoute(request, async (context) => {
    const store = getClinicStore();
    if ((await store.countUsers()) > 0) {
      return json({ error: 'Clinic accounts are already initialized. Please sign in.' }, 403);
    }
    const schema = z.object({
      doctorName: z.string().min(2).max(100),
      doctorEmail: z.string().email(),
      doctorPassword: z.string().min(8).max(128),
      qualification: z.string().max(120).optional(),
      registrationNumber: z.string().max(60).optional(),
      receptionistName: z.string().min(2).max(100).optional(),
      receptionistEmail: z.string().email().optional(),
      receptionistPassword: z.string().min(8).max(128).optional(),
    });
    const parsed = schema.safeParse(await body(context));
    if (!parsed.success) return json({ error: firstIssue(parsed, 'Invalid setup data') }, 400);
    const data = parsed.data;
    if ((data.receptionistEmail && !data.receptionistPassword) || (!data.receptionistEmail && data.receptionistPassword)) {
      return json({ error: 'Both receptionist email and password are required when adding a receptionist' }, 400);
    }
    const doctor = await store.createUser({
      name: data.doctorName,
      email: data.doctorEmail,
      passwordHash: hashPassword(data.doctorPassword),
      role: 'DOCTOR',
      qualification: data.qualification || 'MBBS, MD (General Medicine)',
      registrationNumber: data.registrationNumber || 'G-24819',
      specialization: 'General Medicine',
    });
    await store.updateSettings({
      doctorDisplayName: doctor.name,
      doctorQualification: doctor.qualification || 'MBBS, MD (General Medicine)',
      doctorRegistrationNumber: doctor.registrationNumber || 'G-24819',
    });
    let receptionist = null;
    if (data.receptionistEmail && data.receptionistPassword) {
      if (data.receptionistEmail.toLowerCase() === data.doctorEmail.toLowerCase()) {
        return json({ error: 'Receptionist email must differ from Doctor email' }, 400);
      }
      receptionist = await store.createUser({
        name: data.receptionistName || 'Front Desk Receptionist',
        email: data.receptionistEmail,
        passwordHash: hashPassword(data.receptionistPassword),
        role: 'RECEPTIONIST',
      });
    }
    await store.createAuditLog({
      userId: doctor.id,
      userName: doctor.name,
      userRole: 'DOCTOR',
      action: 'INITIAL_CLINIC_SETUP',
      entityType: 'USER',
      entityId: doctor.id,
      details: `Initialized Savani Clinic Doctor account${receptionist ? ' and Receptionist account' : ''}`,
      ipAddress: context.ipAddress,
    });
    const token = signSessionToken({ sub: doctor.id, role: doctor.role, name: doctor.name, email: doctor.email });
    return json({ user: doctor, token, receptionistCreated: Boolean(receptionist) }, 201, { 'Set-Cookie': authCookie(token) });
  });
}

async function authLogin(request: Request): Promise<Response> {
  return publicRoute(request, async (context) => {
    const parsed = z.object({ email: z.string().email(), password: z.string().min(1) }).safeParse(await body(context));
    if (!parsed.success) return json({ error: 'Valid email and password are required' }, 400);
    const { email, password } = parsed.data;
    const store = getClinicStore();
    const user = await store.findUserByEmail(email);
    const envDocEmail = process.env.DOCTOR_EMAIL?.trim().toLowerCase();
    const envDocPass = process.env.DOCTOR_PASSWORD?.trim();
    const matchesEnvOverride = Boolean(envDocEmail && envDocPass && email.trim().toLowerCase() === envDocEmail && password === envDocPass);
    if (!user || (!matchesEnvOverride && !verifyPassword(password, user.passwordHash))) {
      await store.createAuditLog({
        action: 'LOGIN_FAILED',
        entityType: 'AUTH',
        details: `Failed login attempt for ${email}`,
        ipAddress: context.ipAddress,
      });
      return json({ error: 'Invalid email or password' }, 401);
    }
    if (!user.active) return json({ error: 'This account has been disabled by the clinic administrator' }, 403);
    const token = signSessionToken({ sub: user.id, role: user.role, name: user.name, email: user.email });
    await store.createAuditLog({
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: 'LOGIN_SUCCESS',
      entityType: 'AUTH',
      entityId: user.id,
      details: `${user.role} signed in`,
      ipAddress: context.ipAddress,
    });
    const { passwordHash: _ignored, ...safeUser } = user;
    return json({ user: safeUser, token }, 200, { 'Set-Cookie': authCookie(token) });
  });
}

async function authLogout(request: Request): Promise<Response> {
  return authenticated(request, async (context) => {
    if (context.user) {
      await getClinicStore().createAuditLog({
        userId: context.user.id,
        userName: context.user.name,
        userRole: context.user.role,
        action: 'LOGOUT',
        entityType: 'AUTH',
        entityId: context.user.id,
        details: `${context.user.role} signed out`,
        ipAddress: context.ipAddress,
      }).catch(() => undefined);
    }
    return json({ ok: true }, 200, { 'Set-Cookie': authCookie('', true) });
  });
}

async function authMe(request: Request): Promise<Response> {
  return authenticated(request, async (context) => {
    const user = context.user!;
    const { passwordHash: _ignored, ...safeUser } = user;
    const token = context.token || signSessionToken({ sub: user.id, role: user.role, name: user.name, email: user.email });
    return json({ user: safeUser, token });
  });
}

async function patientsList(request: Request): Promise<Response> {
  return run(request, async ({ url }) => {
    const patients = await getClinicStore().listPatients(
      url.searchParams.get('search') || undefined,
      (url.searchParams.get('category') || undefined) as PatientCategory | undefined,
    );
    return json({ patients });
  });
}

async function patientLookup(request: Request, mobile: string): Promise<Response> {
  return run(request, async () => json({ patient: await getClinicStore().findPatientByMobile(mobile) }));
}

async function patientGet(request: Request, id: string): Promise<Response> {
  return run(request, async ({ user }) => {
    const store = getClinicStore();
    const patient = await store.findPatientById(id);
    if (!patient) return json({ error: 'Patient not found' }, 404);
    const appointments = await store.listAppointments({ patientId: patient.id });
    if (user!.role === 'RECEPTIONIST') return json({ patient, appointments });
    const [consultations, prescriptions] = await Promise.all([
      store.listConsultationsByPatient(patient.id),
      store.listPrescriptions({ patientId: patient.id }),
    ]);
    return json({ patient, appointments, consultations, prescriptions });
  });
}

async function patientsCreate(request: Request): Promise<Response> {
  return run(request, async (context) => {
    const parsed = patientSchema.safeParse(await body(context));
    if (!parsed.success) return json({ error: firstIssue(parsed, 'Invalid patient details') }, 400);
    const store = getClinicStore();
    try {
      const patient = await store.createPatient(parsed.data);
      emitPatientRegistered(patient);
      await store.createAuditLog({
        userId: context.user!.id,
        userName: context.user!.name,
        userRole: context.user!.role,
        action: 'PATIENT_REGISTERED',
        entityType: 'PATIENT',
        entityId: patient.id,
        details: `Registered patient ${patient.fullName} (${patient.patientCode})`,
        ipAddress: context.ipAddress,
      });
      return json({ patient }, 201);
    } catch (error: any) {
      if (error?.message?.includes('already exists')) return json({ error: error.message }, 409);
      throw error;
    }
  });
}

async function patientsMerge(request: Request): Promise<Response> {
  return run(request, async (context) => {
    const parsed = z.object({ primaryId: z.string().min(1), duplicateId: z.string().min(1) }).safeParse(await body(context));
    if (!parsed.success) return json({ error: 'Both primaryId and duplicateId are required' }, 400);
    const store = getClinicStore();
    try {
      const merged = await store.mergePatientsAtomic(parsed.data.primaryId, parsed.data.duplicateId);
      await store.createAuditLog({
        userId: context.user!.id, userName: context.user!.name, userRole: context.user!.role,
        action: 'PATIENTS_MERGED', entityType: 'PATIENT', entityId: merged.id,
        details: `Merged duplicate patient ${parsed.data.duplicateId} into ${merged.patientCode}`,
        ipAddress: context.ipAddress,
      });
      return json({ patient: merged });
    } catch (error: any) {
      if (error?.message?.includes('not found') || error?.message?.includes('Cannot merge')) return json({ error: error.message }, 400);
      throw error;
    }
  }, doctorRole);
}

async function patientUpdate(request: Request, id: string): Promise<Response> {
  return run(request, async (context) => {
    const parsed = patientSchema.partial().safeParse(await body(context));
    if (!parsed.success) return json({ error: firstIssue(parsed, 'Invalid update data') }, 400);
    const store = getClinicStore();
    const updated = await store.updatePatient(id, parsed.data);
    if (!updated) return json({ error: 'Patient not found' }, 404);
    await store.createAuditLog({
      userId: context.user!.id, userName: context.user!.name, userRole: context.user!.role,
      action: 'PATIENT_UPDATED', entityType: 'PATIENT', entityId: updated.id,
      details: `Updated profile for ${updated.fullName} (${updated.patientCode})`,
      ipAddress: context.ipAddress,
    });
    return json({ patient: updated });
  });
}

async function patientDelete(request: Request, id: string): Promise<Response> {
  return run(request, async (context) => {
    const deleted = await getClinicStore().deletePatientAtomic(id, {
      userId: context.user!.id,
      userName: context.user!.name,
      userRole: context.user!.role,
      ipAddress: context.ipAddress,
    });
    if (!deleted) return json({ error: 'Patient not found' }, 404);
    emitPatientDeleted(id);
    return json({ ok: true });
  }, doctorRole);
}

async function appointmentsSlots(request: Request): Promise<Response> {
  return run(request, async ({ url }) => {
    const date = url.searchParams.get('date') || new Date().toISOString().slice(0, 10);
    const store = getClinicStore();
    const doctor = await store.getPrimaryDoctor();
    if (!doctor) return json({ error: 'No active doctor profile configured' }, 400);
    const availableSlots = await generateAvailableSlotsForDate(store, date, doctor.id);
    const bookedSlots = await store.getBookedSlots(date, doctor.id);
    return json({ date, doctorId: doctor.id, doctorName: doctor.name, availableSlots, bookedSlots });
  });
}

async function appointmentsStats(request: Request): Promise<Response> {
  return run(request, async ({ url }) => {
    const date = url.searchParams.get('date') || new Date().toISOString().slice(0, 10);
    return json({ stats: await getClinicStore().getDailyStats(date) });
  });
}

async function appointmentsList(request: Request): Promise<Response> {
  return run(request, async ({ url }) => {
    const appointments = await getClinicStore().listAppointments({
      date: url.searchParams.get('date') || undefined,
      status: (url.searchParams.get('status') || undefined) as AppointmentStatus | undefined,
      source: (url.searchParams.get('source') || undefined) as BookingSource | undefined,
      search: url.searchParams.get('search') || undefined,
    });
    return json({ appointments });
  });
}

async function appointmentsCreate(request: Request): Promise<Response> {
  return run(request, async (context) => {
    const parsed = appointmentSchema.safeParse(await body(context));
    if (!parsed.success) return json({ error: firstIssue(parsed, 'Invalid appointment request') }, 400);
    const data = parsed.data;
    const store = getClinicStore();
    const doctor = await store.getPrimaryDoctor();
    if (!doctor) return json({ error: 'No active doctor profile configured' }, 400);
    let patientId = data.patientId;
    if (!patientId && data.newPatient) {
      const existing = await store.findPatientByMobile(data.newPatient.mobile);
      if (existing) patientId = existing.id;
      else {
        const createdPatient = await store.createPatient(data.newPatient);
        patientId = createdPatient.id;
        emitPatientRegistered(createdPatient);
      }
    }
    if (!patientId) return json({ error: 'Please select an existing patient or provide new patient details' }, 400);
    try {
      const appointment = await store.createAppointmentAtomic({
        patientId,
        doctorId: doctor.id,
        date: data.date,
        timeSlot: data.timeSlot,
        bookingSource: data.bookingSource,
        appointmentType: data.appointmentType,
        notes: data.notes,
        createdByUserId: context.user!.id,
      });
      emitNewAppointment(appointment);
      const notifType = data.bookingSource === 'WALK_IN' ? 'WALK_IN_REGISTERED' : 'WHATSAPP_BOOKING';
      if (data.bookingSource === 'WALK_IN' || data.bookingSource === 'RECEPTIONIST') {
        const notif = await store.createNotification({
          targetRole: 'DOCTOR',
          type: 'WALK_IN_REGISTERED',
          title: data.bookingSource === 'WALK_IN' ? 'New Walk-in Patient' : 'New Appointment Scheduled',
          message: `${appointment.patientName} (${appointment.tokenDisplay}) registered for ${appointment.date} at ${appointment.timeSlot}.`,
          appointmentId: appointment.id, patientId: appointment.patientId, patientCode: appointment.patientCode,
          patientName: appointment.patientName, patientMobile: appointment.patientMobile,
          tokenDisplay: appointment.tokenDisplay, appointmentTime: appointment.timeSlot,
          bookingSource: appointment.bookingSource,
        });
        emitNotificationCreated(notif);
      } else if (notifType === 'WHATSAPP_BOOKING') {
        const notif = await store.createNotification({
          targetRole: 'ALL', type: 'WHATSAPP_BOOKING', title: 'New WhatsApp Booking',
          message: `${appointment.patientName} (${appointment.tokenDisplay}) scheduled for ${appointment.date} at ${appointment.timeSlot}.`,
          appointmentId: appointment.id, patientId: appointment.patientId, patientCode: appointment.patientCode,
          patientName: appointment.patientName, tokenDisplay: appointment.tokenDisplay,
          appointmentTime: appointment.timeSlot, bookingSource: appointment.bookingSource,
        });
        emitNotificationCreated(notif);
      }
      await store.createAuditLog({
        userId: context.user!.id, userName: context.user!.name, userRole: context.user!.role,
        action: 'APPOINTMENT_CREATED', entityType: 'APPOINTMENT', entityId: appointment.id,
        details: `Booked ${appointment.appointmentCode} (${appointment.tokenDisplay}) via ${appointment.bookingSource} for ${appointment.patientName}`,
        ipAddress: context.ipAddress,
      });
      return json({ appointment }, 201);
    } catch (error: any) {
      if (error?.message?.includes('already booked') || error?.message?.includes('capacity') || error?.message?.includes('not found')) {
        return json({ error: error.message }, 409);
      }
      throw error;
    }
  });
}

async function appointmentSend(request: Request, id: string): Promise<Response> {
  return run(request, async (context) => {
    const store = getClinicStore();
    try {
      const { appointment, notification } = await store.sendPatientToDoctorAtomic(id, context.user!.id, context.user!.name);
      await store.createAuditLog({
        userId: context.user!.id, userName: context.user!.name, userRole: context.user!.role,
        action: 'PATIENT_SENT_TO_DOCTOR', entityType: 'APPOINTMENT', entityId: appointment.id,
        details: `${context.user!.name} sent ${appointment.patientName} (${appointment.tokenDisplay}) to doctor`,
        ipAddress: context.ipAddress,
      });
      emitPatientSentToDoctor(appointment, notification);
      return json({ appointment, notification });
    } catch (error: any) {
      if (error?.message?.includes('already been sent') || error?.message?.includes('already') ||
        error?.message?.includes('Cannot send') || error?.message?.includes('concurrently')) {
        return json({ error: error.message }, 409);
      }
      if (error?.message?.includes('not found') || error?.message?.includes('not registered')) {
        return json({ error: error.message }, 404);
      }
      throw error;
    }
  });
}

async function appointmentStatus(request: Request, id: string): Promise<Response> {
  return run(request, async (context) => {
    const parsed = statusSchema.safeParse(await body(context));
    if (!parsed.success) return json({ error: 'Invalid status' }, 400);
    const status = parsed.data.status;
    if (context.user!.role === 'RECEPTIONIST' && (status === 'COMPLETED' || status === 'IN_CONSULTATION')) {
      return json({ error: 'Only the doctor can start or complete a medical consultation' }, 403);
    }
    const store = getClinicStore();
    try {
      const updated = await store.updateAppointmentStatusAtomic(id, status, {
        userId: context.user!.id, userName: context.user!.name, role: context.user!.role,
      });
      emitAppointmentUpdated(updated);
      let notificationData: {
        targetRole: UserRole;
        type: NotificationType;
        title: string;
        message: string;
      } | undefined;
      if (status === 'CALLED' && context.user!.role === 'DOCTOR') {
        notificationData = {
          targetRole: 'RECEPTIONIST', type: 'DOCTOR_CALLED_PATIENT', title: 'Doctor Called Next Patient',
          message: `${context.user!.name} called ${updated.patientName} (${updated.tokenDisplay}).`,
        };
      } else if (status === 'IN_CONSULTATION' && context.user!.role === 'DOCTOR') {
        notificationData = {
          targetRole: 'RECEPTIONIST', type: 'CONSULTATION_STARTED', title: 'Consultation Started',
          message: `${context.user!.name} started consultation for ${updated.patientName} (${updated.tokenDisplay}).`,
        };
      } else if (status === 'COMPLETED' && context.user!.role === 'DOCTOR') {
        notificationData = {
          targetRole: 'RECEPTIONIST', type: 'CONSULTATION_COMPLETED', title: 'Consultation Completed',
          message: `${updated.patientName} (${updated.tokenDisplay}) consultation is completed.`,
        };
      } else if (status === 'CANCELLED') {
        notificationData = {
          targetRole: context.user!.role === 'DOCTOR' ? 'RECEPTIONIST' : 'DOCTOR',
          type: 'APPOINTMENT_CANCELLED', title: 'Appointment Cancelled',
          message: `${updated.patientName} (${updated.tokenDisplay}) was cancelled by ${context.user!.name}.`,
        };
      }
      if (notificationData) {
        const notification = await store.createNotification({
          ...notificationData,
          appointmentId: updated.id, patientId: updated.patientId,
          patientName: updated.patientName, tokenDisplay: updated.tokenDisplay,
        });
        emitNotificationCreated(notification);
      }
      await store.createAuditLog({
        userId: context.user!.id, userName: context.user!.name, userRole: context.user!.role,
        action: 'APPOINTMENT_STATUS_UPDATED', entityType: 'APPOINTMENT', entityId: updated.id,
        details: `Changed status of ${updated.appointmentCode} (${updated.tokenDisplay}) to ${updated.status}`,
        ipAddress: context.ipAddress,
      });
      return json({ appointment: updated });
    } catch (error: any) {
      if (error?.message?.includes('Only the doctor') || error?.message?.includes('Cannot alter')) return json({ error: error.message }, 403);
      if (error?.message?.includes('not found')) return json({ error: error.message }, 404);
      throw error;
    }
  });
}

async function appointmentReschedule(request: Request, id: string): Promise<Response> {
  return run(request, async (context) => {
    const parsed = rescheduleSchema.safeParse(await body(context));
    if (!parsed.success) return json({ error: 'Valid date and time slot are required' }, 400);
    const store = getClinicStore();
    try {
      const updated = await store.rescheduleAppointmentAtomic(id, parsed.data.date, parsed.data.timeSlot);
      emitAppointmentUpdated(updated);
      const notification = await store.createNotification({
        targetRole: 'ALL', type: 'APPOINTMENT_RESCHEDULED', title: 'Appointment Rescheduled',
        message: `${updated.patientName} rescheduled to ${updated.date} at ${updated.timeSlot} (${updated.tokenDisplay}).`,
        appointmentId: updated.id, patientId: updated.patientId,
        patientName: updated.patientName, tokenDisplay: updated.tokenDisplay,
      });
      emitNotificationCreated(notification);
      await store.createAuditLog({
        userId: context.user!.id, userName: context.user!.name, userRole: context.user!.role,
        action: 'APPOINTMENT_RESCHEDULED', entityType: 'APPOINTMENT', entityId: updated.id,
        details: `Rescheduled ${updated.appointmentCode} to ${updated.date} ${updated.timeSlot}`,
        ipAddress: context.ipAddress,
      });
      return json({ appointment: updated });
    } catch (error: any) {
      if (error?.message?.includes('already booked') || error?.message?.includes('Cannot reschedule')) return json({ error: error.message }, 409);
      throw error;
    }
  });
}

async function consultationGet(request: Request, appointmentId: string): Promise<Response> {
  return run(request, async () => {
    const store = getClinicStore();
    const appointment = await store.findAppointmentById(appointmentId);
    if (!appointment) return json({ error: 'Appointment not found' }, 404);
    const [patient, consultation, previousConsultations, previousPrescriptions, settings, payments] = await Promise.all([
      store.findPatientById(appointment.patientId),
      store.findConsultationByAppointment(appointment.id),
      store.listConsultationsByPatient(appointment.patientId),
      store.listPrescriptions({ patientId: appointment.patientId }),
      store.getSettings(),
      store.listPayments({ category: 'CONSULTATION' }),
    ]);
    const payment = consultation ? payments.find((item) => item.referenceId === consultation.id) || null : null;
    return json({
      appointment, patient, consultation, payment,
      previousConsultations: previousConsultations.filter((item) => item.appointmentId !== appointment.id),
      previousPrescriptions, defaultConsultationFee: settings.defaultConsultationFee, clinicSettings: settings,
    });
  }, doctorRole);
}

async function consultationSave(request: Request): Promise<Response> {
  return run(request, async (context) => {
    const parsed = consultationSchema.safeParse(await body(context));
    if (!parsed.success) return json({ error: firstIssue(parsed, 'Invalid consultation payload') }, 400);
    const store = getClinicStore();
    const result = await store.saveConsultationAtomic({ ...parsed.data, doctorId: context.user!.id });
    emitAppointmentUpdated(result.appointment);
    if (parsed.data.status === 'COMPLETED') {
      const notification = await store.createNotification({
        targetRole: 'RECEPTIONIST', type: 'CONSULTATION_COMPLETED', title: 'Consultation Completed',
        message: `${context.user!.name} completed consultation for ${result.appointment.patientName} (${result.appointment.tokenDisplay}).`,
        appointmentId: result.appointment.id, patientId: result.appointment.patientId,
        patientName: result.appointment.patientName, tokenDisplay: result.appointment.tokenDisplay,
      });
      emitNotificationCreated(notification);
    }
    await store.createAuditLog({
      userId: context.user!.id, userName: context.user!.name, userRole: 'DOCTOR',
      action: parsed.data.status === 'COMPLETED' ? 'CONSULTATION_COMPLETED' : 'CONSULTATION_DRAFT_SAVED',
      entityType: 'CONSULTATION', entityId: result.consultation.id,
      details: `${parsed.data.status === 'COMPLETED' ? 'Completed' : 'Saved draft'} consultation for ${result.appointment.patientName}`,
      ipAddress: context.ipAddress,
    });
    return json(result);
  }, doctorRole);
}

async function prescriptionsList(request: Request): Promise<Response> {
  return run(request, async ({ url }) => {
    const [prescriptions, clinicSettings] = await Promise.all([
      getClinicStore().listPrescriptions({
        patientId: url.searchParams.get('patientId') || undefined,
        search: url.searchParams.get('search') || undefined,
      }),
      getClinicStore().getSettings(),
    ]);
    return json({ prescriptions, clinicSettings });
  }, doctorRole);
}

async function prescriptionGet(request: Request, id: string): Promise<Response> {
  return run(request, async () => {
    const store = getClinicStore();
    const prescription = await store.findPrescriptionById(id);
    if (!prescription) return json({ error: 'Prescription not found' }, 404);
    return json({ prescription, clinicSettings: await store.getSettings() });
  }, doctorRole);
}

async function notificationsList(request: Request): Promise<Response> {
  return run(request, async (context) => {
    const role = context.user!.role;
    const [notifications, pendingArrivals] = await Promise.all([
      getClinicStore().listNotifications(role),
      role === 'DOCTOR' ? getClinicStore().listUnacknowledgedArrivals() : Promise.resolve([]),
    ]);
    return json({ notifications, pendingArrivals });
  });
}

async function notificationAcknowledge(request: Request, id: string): Promise<Response> {
  return run(request, async () => {
    const updated = await getClinicStore().acknowledgeNotification(id);
    if (!updated) return json({ error: 'Notification not found' }, 404);
    emitNotificationAcknowledged(updated);
    return json({ notification: updated });
  }, doctorRole);
}

async function notificationsMarkRead(request: Request): Promise<Response> {
  return run(request, async (context) => {
    await getClinicStore().markAllNotificationsRead(context.user!.role);
    return json({ ok: true });
  });
}

async function medicinesList(request: Request): Promise<Response> {
  return run(request, async ({ url }) => {
    const store = getClinicStore();
    const [medicines, settings] = await Promise.all([
      store.listMedicines(url.searchParams.get('search') || undefined), store.getSettings(),
    ]);
    const today = new Date().toISOString().slice(0, 10);
    const warningCutoff = new Date(Date.now() + settings.expiryWarningDays * 86400000).toISOString().slice(0, 10);
    const lowStockAlerts = medicines.filter((item) => item.availableStock <= item.minimumStock);
    const expiredMedicines = medicines.filter((item) => item.expiryDate < today && item.availableStock > 0);
    const expiringSoon = medicines.filter((item) => item.expiryDate >= today && item.expiryDate <= warningCutoff && item.availableStock > 0);
    return json({
      medicines,
      alerts: {
        lowStockCount: lowStockAlerts.length, expiredCount: expiredMedicines.length,
        expiringSoonCount: expiringSoon.length, lowStockAlerts, expiredMedicines, expiringSoon,
      },
    });
  }, doctorRole);
}

async function medicineCreate(request: Request): Promise<Response> {
  return run(request, async (context) => {
    const parsed = medicineSchema.safeParse(await body(context));
    if (!parsed.success) return json({ error: firstIssue(parsed, 'Invalid medicine data') }, 400);
    const store = getClinicStore();
    const medicine = await store.createMedicine(parsed.data);
    if (medicine.availableStock > 0) {
      await store.createAuditLog({
        userId: context.user!.id, userName: context.user!.name, userRole: 'DOCTOR',
        action: 'MEDICINE_ADDED', entityType: 'MEDICINE', entityId: medicine.id,
        details: `Added ${medicine.name} (${medicine.medicineCode}) with stock ${medicine.availableStock}`,
        ipAddress: context.ipAddress,
      });
    }
    return json({ medicine }, 201);
  }, doctorRole);
}

async function medicineUpdate(request: Request, id: string): Promise<Response> {
  return run(request, async (context) => {
    const parsed = medicineSchema.partial().safeParse(await body(context));
    if (!parsed.success) return json({ error: firstIssue(parsed, 'Invalid medicine update') }, 400);
    const store = getClinicStore();
    const updated = await store.updateMedicine(id, parsed.data);
    if (!updated) return json({ error: 'Medicine not found' }, 404);
    await store.createAuditLog({
      userId: context.user!.id, userName: context.user!.name, userRole: 'DOCTOR',
      action: 'MEDICINE_UPDATED', entityType: 'MEDICINE', entityId: updated.id,
      details: `Updated ${updated.name} (${updated.medicineCode})`, ipAddress: context.ipAddress,
    });
    return json({ medicine: updated });
  }, doctorRole);
}

async function medicineStock(request: Request, id: string): Promise<Response> {
  return run(request, async (context) => {
    const schema = z.object({
      type: z.enum(['STOCK_IN', 'STOCK_OUT', 'PURCHASE', 'ADJUSTMENT', 'EXPIRED']),
      quantity: z.coerce.number().int().min(1),
      unitCost: z.coerce.number().min(0).optional(),
      notes: z.string().max(300).optional(),
    });
    const parsed = schema.safeParse(await body(context));
    if (!parsed.success) return json({ error: firstIssue(parsed, 'Invalid stock adjustment') }, 400);
    const store = getClinicStore();
    try {
      const result = await store.adjustStockAtomic({
        medicineId: id, ...parsed.data, performedByUserId: context.user!.id, performedByName: context.user!.name,
      });
      if (result.medicine.availableStock <= result.medicine.minimumStock) {
        const notification = await store.createNotification({
          targetRole: 'DOCTOR', type: 'LOW_STOCK', title: 'Low Medicine Stock Alert',
          message: `${result.medicine.name} (${result.medicine.batchNumber}) has only ${result.medicine.availableStock} ${result.medicine.unit} left.`,
        });
        emitNotificationCreated(notification);
      }
      return json(result);
    } catch (error: any) {
      if (error?.message?.includes('Insufficient stock')) return json({ error: error.message }, 409);
      throw error;
    }
  }, doctorRole);
}

async function pharmacyTransactions(request: Request): Promise<Response> {
  return run(request, async ({ url }) => {
    const transactions = await getClinicStore().listInventoryTransactions(url.searchParams.get('medicineId') || undefined);
    return json({ transactions });
  }, doctorRole);
}

async function pharmacySales(request: Request): Promise<Response> {
  return run(request, async ({ url }) => {
    const sales = await getClinicStore().listPharmacySales(
      url.searchParams.get('fromDate') || undefined,
      url.searchParams.get('toDate') || undefined,
    );
    return json({
      sales,
      summary: {
        totalAmount: sales.reduce((sum, item) => sum + item.totalAmount, 0),
        totalUnits: sales.reduce((sum, item) => sum + item.quantity, 0),
        count: sales.length,
      },
    });
  }, doctorRole);
}

async function pharmacySale(request: Request): Promise<Response> {
  return run(request, async (context) => {
    const schema = z.object({
      medicineId: z.string().min(1), patientId: z.string().optional(),
      quantity: z.coerce.number().int().min(1),
      paymentMethod: z.enum(['CASH', 'UPI', 'CARD', 'NET_BANKING']).default('CASH'),
    });
    const parsed = schema.safeParse(await body(context));
    if (!parsed.success) return json({ error: firstIssue(parsed, 'Invalid sale details') }, 400);
    const store = getClinicStore();
    try {
      const result = await store.recordPharmacySaleAtomic({
        ...parsed.data, soldByUserId: context.user!.id, soldByName: context.user!.name,
      });
      if (result.medicine.availableStock <= result.medicine.minimumStock) {
        const notification = await store.createNotification({
          targetRole: 'DOCTOR', type: 'LOW_STOCK', title: 'Low Medicine Stock Alert',
          message: `${result.medicine.name} dropped to ${result.medicine.availableStock} ${result.medicine.unit} after sale.`,
        });
        emitNotificationCreated(notification);
      }
      await store.createAuditLog({
        userId: context.user!.id, userName: context.user!.name, userRole: 'DOCTOR',
        action: 'PHARMACY_SALE_RECORDED', entityType: 'PHARMACY_SALE', entityId: result.sale.id,
        details: `Sold ${result.sale.quantity}x ${result.sale.medicineName} (${result.sale.transactionId}) for ${result.sale.totalAmount}`,
        ipAddress: context.ipAddress,
      });
      return json(result, 201);
    } catch (error: any) {
      if (error?.message?.includes('Insufficient stock')) return json({ error: error.message }, 409);
      throw error;
    }
  }, doctorRole);
}

async function analyticsFinancial(request: Request): Promise<Response> {
  return run(request, async ({ url }) => {
    const fromDate = url.searchParams.get('fromDate') || undefined;
    const toDate = url.searchParams.get('toDate') || undefined;
    const store = getClinicStore();
    const [allPayments, filteredPayments, sales, settings] = await Promise.all([
      store.listPayments(), store.listPayments({ fromDate, toDate }),
      store.listPharmacySales(fromDate, toDate), store.getSettings(),
    ]);
    const today = new Date().toISOString().slice(0, 10);
    const monthPrefix = today.slice(0, 7);
    const yearPrefix = today.slice(0, 4);
    let totalRevenue = 0, consultationRevenue = 0, pharmacyRevenue = 0, pendingAmount = 0;
    for (const payment of filteredPayments) {
      if (payment.status === 'PAID') {
        totalRevenue += payment.amount;
        if (payment.category === 'CONSULTATION') consultationRevenue += payment.amount;
        if (payment.category === 'PHARMACY') pharmacyRevenue += payment.amount;
      } else if (payment.status === 'PENDING') pendingAmount += payment.amount;
    }
    let dailyRevenue = 0, monthlyRevenue = 0, yearlyRevenue = 0;
    for (const payment of allPayments) {
      if (payment.status !== 'PAID') continue;
      if (payment.date === today) dailyRevenue += payment.amount;
      if (payment.date.startsWith(monthPrefix)) monthlyRevenue += payment.amount;
      if (payment.date.startsWith(yearPrefix)) yearlyRevenue += payment.amount;
    }
    const dailyMap = new Map<string, { date: string; consultation: number; pharmacy: number; total: number }>();
    for (const payment of filteredPayments) {
      if (payment.status !== 'PAID') continue;
      const entry = dailyMap.get(payment.date) || { date: payment.date, consultation: 0, pharmacy: 0, total: 0 };
      if (payment.category === 'CONSULTATION') entry.consultation += payment.amount;
      if (payment.category === 'PHARMACY') entry.pharmacy += payment.amount;
      entry.total += payment.amount;
      dailyMap.set(payment.date, entry);
    }
    return json({
      clinicName: settings.clinicName,
      summary: {
        totalRevenue, consultationRevenue, pharmacyRevenue, dailyRevenue, monthlyRevenue, yearlyRevenue,
        pendingAmount, transactionCount: filteredPayments.length, pharmacySalesCount: sales.length,
      },
      revenueSeries: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
      payments: filteredPayments,
    });
  }, doctorRole);
}

async function paymentUpdate(request: Request, id: string): Promise<Response> {
  return run(request, async (context) => {
    const parsed = z.object({
      status: z.enum(['PAID', 'PENDING', 'REFUNDED']),
      method: z.enum(['CASH', 'UPI', 'CARD', 'NET_BANKING']).optional(),
    }).safeParse(await body(context));
    if (!parsed.success) return json({ error: 'Invalid payment update' }, 400);
    const store = getClinicStore();
    const updated = await store.updatePaymentStatus(id, parsed.data.status, parsed.data.method);
    if (!updated) return json({ error: 'Payment not found' }, 404);
    await store.createAuditLog({
      userId: context.user!.id, userName: context.user!.name, userRole: 'DOCTOR',
      action: 'PAYMENT_STATUS_UPDATED', entityType: 'PAYMENT', entityId: updated.id,
      details: `Updated receipt ${updated.receiptNumber} to ${updated.status}`, ipAddress: context.ipAddress,
    });
    return json({ payment: updated });
  }, doctorRole);
}

async function analyticsWhatsapp(request: Request): Promise<Response> {
  return run(request, async () => {
    const appointments = await getClinicStore().listAppointments();
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const weekAgo = new Date(now.getTime() - 7 * 86400000).toISOString().slice(0, 10);
    const month = today.slice(0, 7);
    const whatsapp = appointments.filter((item) => item.bookingSource === 'WHATSAPP');
    const comparisonSeries: Array<{ date: string; whatsapp: number; walkIn: number; receptionist: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const date = new Date(now.getTime() - i * 86400000).toISOString().slice(0, 10);
      const day = appointments.filter((item) => item.date === date && item.status !== 'CANCELLED');
      comparisonSeries.push({
        date,
        whatsapp: day.filter((item) => item.bookingSource === 'WHATSAPP').length,
        walkIn: day.filter((item) => item.bookingSource === 'WALK_IN').length,
        receptionist: day.filter((item) => item.bookingSource === 'RECEPTIONIST').length,
      });
    }
    return json({
      summary: {
        totalWhatsapp: whatsapp.length,
        todayWhatsapp: whatsapp.filter((item) => item.date === today).length,
        weekWhatsapp: whatsapp.filter((item) => item.date >= weekAgo && item.date <= today).length,
        monthWhatsapp: whatsapp.filter((item) => item.date.startsWith(month)).length,
        confirmedWhatsapp: whatsapp.filter((item) => item.status !== 'CANCELLED').length,
        cancelledWhatsapp: whatsapp.filter((item) => item.status === 'CANCELLED').length,
        totalWalkIn: appointments.filter((item) => item.bookingSource === 'WALK_IN').length,
        totalReceptionist: appointments.filter((item) => item.bookingSource === 'RECEPTIONIST').length,
      },
      comparisonSeries,
    });
  });
}

async function publicClinicInfo(request: Request): Promise<Response> {
  return run(request, async () => {
    const settings = await getClinicStore().getSettings();
    return json({
      clinicName: settings.clinicName, clinicAddress: settings.clinicAddress, clinicPhone: settings.clinicPhone,
      doctorDisplayName: settings.doctorDisplayName, morningStart: settings.morningStart, morningEnd: settings.morningEnd,
      eveningStart: settings.eveningStart, eveningEnd: settings.eveningEnd,
      slotDurationMinutes: settings.slotDurationMinutes, tokenPrefix: settings.tokenPrefix,
    });
  });
}

async function settingsGet(request: Request): Promise<Response> {
  return run(request, async () => json({ settings: await getClinicStore().getSettings() }), doctorRole);
}

async function settingsUpdate(request: Request): Promise<Response> {
  return run(request, async (context) => {
    const parsed = settingsSchema.safeParse(await body(context));
    if (!parsed.success) return json({ error: firstIssue(parsed, 'Invalid settings payload') }, 400);
    const store = getClinicStore();
    const settings = await store.updateSettings(parsed.data);
    await store.createAuditLog({
      userId: context.user!.id, userName: context.user!.name, userRole: 'DOCTOR',
      action: 'SETTINGS_UPDATED', entityType: 'CLINIC_SETTINGS', entityId: settings.id,
      details: 'Updated Savani Clinic configuration settings', ipAddress: context.ipAddress,
    });
    return json({ settings });
  }, doctorRole);
}

async function staffList(request: Request): Promise<Response> {
  return run(request, async () => json({ staff: await getClinicStore().listUsers('RECEPTIONIST') }), doctorRole);
}

async function staffCreate(request: Request): Promise<Response> {
  return run(request, async (context) => {
    const parsed = z.object({
      name: z.string().min(2).max(100), email: z.string().email(),
      password: z.string().min(8).max(128), phone: z.string().max(25).optional(),
    }).safeParse(await body(context));
    if (!parsed.success) return json({ error: firstIssue(parsed, 'Invalid receptionist details') }, 400);
    const store = getClinicStore();
    if (await store.findUserByEmail(parsed.data.email)) return json({ error: 'An account with this email already exists' }, 409);
    const user = await store.createUser({
      name: parsed.data.name, email: parsed.data.email, passwordHash: hashPassword(parsed.data.password),
      role: 'RECEPTIONIST', phone: parsed.data.phone,
    });
    await store.createAuditLog({
      userId: context.user!.id, userName: context.user!.name, userRole: 'DOCTOR',
      action: 'RECEPTIONIST_CREATED', entityType: 'USER', entityId: user.id,
      details: `Created receptionist account ${user.email}`, ipAddress: context.ipAddress,
    });
    return json({ user }, 201);
  }, doctorRole);
}

async function staffToggle(request: Request, id: string): Promise<Response> {
  return run(request, async (context) => {
    const store = getClinicStore();
    const target = await store.findUserById(id);
    if (!target || target.role !== 'RECEPTIONIST') return json({ error: 'Receptionist account not found' }, 404);
    const updated = await store.updateUser(target.id, { active: !target.active });
    await store.createAuditLog({
      userId: context.user!.id, userName: context.user!.name, userRole: 'DOCTOR',
      action: updated?.active ? 'RECEPTIONIST_ENABLED' : 'RECEPTIONIST_DISABLED',
      entityType: 'USER', entityId: target.id,
      details: `${updated?.active ? 'Enabled' : 'Disabled'} receptionist ${target.email}`,
      ipAddress: context.ipAddress,
    });
    return json({ user: updated });
  }, doctorRole);
}

async function staffResetPassword(request: Request, id: string): Promise<Response> {
  return run(request, async (context) => {
    const parsed = z.object({ password: z.string().min(8).max(128) }).safeParse(await body(context));
    if (!parsed.success) return json({ error: 'Password must be at least 8 characters' }, 400);
    const store = getClinicStore();
    const target = await store.findUserById(id);
    if (!target || target.role !== 'RECEPTIONIST') return json({ error: 'Receptionist account not found' }, 404);
    await store.updateUser(target.id, { passwordHash: hashPassword(parsed.data.password) });
    await store.createAuditLog({
      userId: context.user!.id, userName: context.user!.name, userRole: 'DOCTOR',
      action: 'RECEPTIONIST_PASSWORD_RESET', entityType: 'USER', entityId: target.id,
      details: `Reset credentials for receptionist ${target.email}`, ipAddress: context.ipAddress,
    });
    return json({ ok: true });
  }, doctorRole);
}

async function auditLogs(request: Request): Promise<Response> {
  return run(request, async ({ url }) => {
    const limit = Math.min(250, Math.max(10, Number(url.searchParams.get('limit')) || 100));
    return json({ logs: await getClinicStore().listAuditLogs(limit) });
  }, doctorRole);
}

async function seedSampleData(request: Request): Promise<Response> {
  return run(request, async (context) => {
    const store = getClinicStore();
    if ((await store.listPatients()).length > 0) {
      return json({ error: 'Sample data can only be loaded into an empty clinic database' }, 409);
    }
    const today = new Date().toISOString().slice(0, 10);
    const doctor = await store.getPrimaryDoctor();
    if (!doctor) return json({ error: 'Doctor profile missing' }, 400);
    const patients = await Promise.all([
      store.createPatient({ fullName: 'Rahul Sharma', mobile: '+919825010001', age: 34, gender: 'MALE', address: 'Navrangpura, Ahmedabad', category: 'REGULAR' }),
      store.createPatient({ fullName: 'Priya Verma', mobile: '+919825010002', age: 29, gender: 'FEMALE', address: 'Satellite, Ahmedabad', category: 'GENERAL' }),
      store.createPatient({ fullName: 'Amit Patel', mobile: '+919825010003', age: 62, gender: 'MALE', address: 'Bodakdev, Ahmedabad', category: 'SENIOR_CITIZEN' }),
      store.createPatient({ fullName: 'Neha Singh', mobile: '+919825010004', age: 41, gender: 'FEMALE', address: 'Vastrapur, Ahmedabad', category: 'GENERAL' }),
    ]);
    const appointments: Array<[number, string, 'WHATSAPP' | 'WALK_IN' | 'RECEPTIONIST', 'FOLLOW_UP' | 'NEW_CONSULTATION' | 'CHECKUP', string]> = [
      [0, '09:30', 'WHATSAPP', 'FOLLOW_UP', 'Blood pressure follow-up'],
      [1, '09:45', 'WHATSAPP', 'NEW_CONSULTATION', 'Seasonal fever & cough'],
      [2, '10:00', 'WALK_IN', 'CHECKUP', 'Routine diabetes review'],
      [3, '10:15', 'RECEPTIONIST', 'NEW_CONSULTATION', 'Migraine evaluation'],
    ];
    for (const [index, timeSlot, bookingSource, appointmentType, notes] of appointments) {
      await store.createAppointmentAtomic({
        patientId: patients[index].id, doctorId: doctor.id, date: today, timeSlot,
        bookingSource, appointmentType, notes, createdByUserId: context.user!.id,
      });
    }
    const nextYear = new Date(Date.now() + 300 * 86400000).toISOString().slice(0, 10);
    const medicines = [
      { name: 'Paracetamol 650mg', genericName: 'Acetaminophen', manufacturer: 'Cipla Ltd', batchNumber: 'BCH-8841', purchasePrice: 18, sellingPrice: 32, availableStock: 120, minimumStock: 25, expiryDate: nextYear, supplierName: 'MedLine Distributors', unit: 'Strips' },
      { name: 'Amoxicillin + Clavulanate 625mg', genericName: 'Co-Amoxiclav', manufacturer: 'Sun Pharma', batchNumber: 'BCH-2094', purchasePrice: 95, sellingPrice: 148, availableStock: 45, minimumStock: 15, expiryDate: nextYear, supplierName: 'MedLine Distributors', unit: 'Strips' },
      { name: 'Pantoprazole 40mg', genericName: 'Pantoprazole Sodium', manufacturer: 'Torrent Pharma', batchNumber: 'BCH-5520', purchasePrice: 42, sellingPrice: 78, availableStock: 12, minimumStock: 20, expiryDate: nextYear, supplierName: 'Gujarat Pharma Supply', unit: 'Strips' },
    ];
    for (const medicine of medicines) await store.createMedicine(medicine);
    await store.createAuditLog({
      userId: context.user!.id, userName: context.user!.name, userRole: 'DOCTOR',
      action: 'DEMO_DATA_LOADED', entityType: 'SYSTEM',
      details: 'Loaded sample patients, appointments, and pharmacy inventory', ipAddress: context.ipAddress,
    });
    return json({ ok: true, message: 'Sample clinic records loaded successfully' });
  }, doctorRole);
}

async function whatsappWebhookVerify(request: Request): Promise<Response> {
  return publicRoute(request, async ({ url }) => {
    const mode = url.searchParams.get('hub.mode');
    const token = url.searchParams.get('hub.verify_token');
    const challenge = url.searchParams.get('hub.challenge');
    const expectedToken = cleanEnvSecret(process.env.WHATSAPP_VERIFY_TOKEN);
    if (mode === 'subscribe' && expectedToken && token === expectedToken && challenge !== null) {
      return text(challenge, 200, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    return new Response(null, { status: 403 });
  });
}

async function whatsappWebhookReceive(request: Request): Promise<Response> {
  try {
    await ensureClinicStore();
    const appSecret = cleanEnvSecret(process.env.WHATSAPP_APP_SECRET);
    if (!appSecret) return json({ error: 'WhatsApp webhook app secret is not configured' }, 503);
    const contentType = request.headers.get('content-type')?.toLowerCase() || '';
    if (!contentType.includes('application/json') && !contentType.includes('+json')) {
      console.warn('[WhatsApp Webhook] Rejected request due to missing or invalid x-hub-signature-256');
      return json({ error: 'Invalid webhook signature' }, 401);
    }
    if (Number(request.headers.get('content-length') || 0) > 2 * 1024 * 1024) {
      return json({ error: 'request entity too large' }, 413);
    }
    const rawBody = Buffer.from(await request.arrayBuffer());
    if (rawBody.byteLength > 2 * 1024 * 1024) return json({ error: 'request entity too large' }, 413);
    const signature = request.headers.get('x-hub-signature-256') || undefined;
    if (!verifyWhatsAppSignature(rawBody, signature, appSecret)) {
      console.warn('[WhatsApp Webhook] Rejected request due to missing or invalid x-hub-signature-256');
      return json({ error: 'Invalid webhook signature' }, 401);
    }
    let payload: any;
    try {
      payload = JSON.parse(rawBody.toString('utf8'));
    } catch {
      return json({ error: 'Invalid JSON' }, 400);
    }
    if (payload?.object !== 'whatsapp_business_account') return text('OK', 200);
    const entries = Array.isArray(payload.entry) ? payload.entry : [];
    setImmediate(() => {
      void (async () => {
        const store = getClinicStore();
        for (const entry of entries) {
          const changes = Array.isArray(entry.changes) ? entry.changes : [];
          for (const change of changes) {
            const value = change?.value;
            if (!value) continue;
            if (Array.isArray(value.statuses)) {
              for (const item of value.statuses) {
                if (!item?.id || !item?.status) continue;
                const status = String(item.status).toUpperCase();
                if (!['SENT', 'DELIVERED', 'READ', 'FAILED'].includes(status)) {
                  console.warn(`[WhatsApp Webhook] Ignoring unknown delivery status: ${status}`);
                  continue;
                }
                const mappedStatus = status as 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';
                const errorMessage = item.errors?.[0]?.title || item.errors?.[0]?.message;
                try {
                  await store.updateWhatsAppDeliveryStatus(String(item.id), mappedStatus, errorMessage);
                } catch (error) {
                  console.error('[WhatsApp Webhook] Failed to update delivery status:', error);
                }
                emitWhatsAppMessageReceived({ wamid: String(item.id), deliveryStatus: mappedStatus });
              }
            }
            if (Array.isArray(value.messages)) {
              for (const message of value.messages) {
                const wamid = String(message.id || '');
                const fromPhone = String(message.from || '');
                const messageText = message.type === 'text' ? message.text?.body
                  : message.type === 'button' ? message.button?.text
                  : message.type === 'interactive'
                    ? message.interactive?.button_reply?.title || message.interactive?.list_reply?.title
                    : undefined;
                if (wamid && fromPhone && messageText) {
                  await processInboundWhatsAppMessage({
                    wamid,
                    fromPhone: `+${fromPhone.replace(/^\+/, '')}`,
                    messageText: String(messageText),
                  }).catch((error: any) => console.error('[WhatsApp Webhook Processing Error]', error?.message || error));
                }
              }
            }
          }
        }
      })().catch((error) => console.error('[WhatsApp Webhook Processing Error]', error));
    });
    return text('OK', 200);
  } catch (error) {
    console.error('[WhatsApp Webhook Error]', error);
    return text('Internal Server Error', 500);
  }
}

async function whatsappStatus(request: Request): Promise<Response> {
  return run(request, async () => json({
    configured: isWhatsAppConfigured(),
    hasAccessToken: Boolean(cleanEnvSecret(process.env.WHATSAPP_ACCESS_TOKEN)),
    hasPhoneNumberId: Boolean(cleanEnvSecret(process.env.WHATSAPP_PHONE_NUMBER_ID)),
    hasVerifyToken: Boolean(cleanEnvSecret(process.env.WHATSAPP_VERIFY_TOKEN)),
    hasAppSecret: Boolean(cleanEnvSecret(process.env.WHATSAPP_APP_SECRET)),
    appUrl: cleanEnvSecret(process.env.APP_URL) || null,
  }), doctorRole);
}

async function whatsappMessages(request: Request): Promise<Response> {
  return run(request, async ({ url }) => {
    const limit = Math.min(200, Math.max(10, Number(url.searchParams.get('limit')) || 100));
    return json({ messages: await getClinicStore().listWhatsAppMessages(limit) });
  }, doctorRole);
}

async function whatsappReminder(request: Request, appointmentId: string): Promise<Response> {
  return run(request, async (context) => {
    const store = getClinicStore();
    const appointment = await store.findAppointmentById(appointmentId);
    if (!appointment) return json({ error: 'Appointment not found' }, 404);
    const settings = await store.getSettings();
    const reminder = `Reminder from ${settings.clinicName}: Dear ${appointment.patientName}, your appointment (${appointment.tokenDisplay}) with ${appointment.doctorName} is scheduled for ${appointment.date} at ${appointment.timeSlot}.`;
    const message = await sendWhatsAppCloudMessage(appointment.patientMobile, reminder, {
      patientId: appointment.patientId, appointmentId: appointment.id, aiIntent: 'REMINDER',
    });
    await store.createAuditLog({
      userId: context.user!.id, userName: context.user!.name, userRole: context.user!.role,
      action: 'WHATSAPP_REMINDER_SENT', entityType: 'APPOINTMENT', entityId: appointment.id,
      details: `Triggered WhatsApp reminder to ${appointment.patientMobile} (${message.deliveryStatus})`,
      ipAddress: context.ipAddress,
    });
    return json({ message });
  });
}
