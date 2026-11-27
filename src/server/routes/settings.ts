import { Router } from 'express';
import { z } from 'zod';
import { getClinicStore } from '../db/index.js';
import { authenticateRequest, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { hashPassword } from '../utils/crypto.js';

const router = Router();
router.use(authenticateRequest);

// Basic clinic info (readable by both roles for header/timings)
router.get('/public-clinic-info', requireRole('DOCTOR', 'RECEPTIONIST'), async (_req, res, next) => {
  try {
    const store = getClinicStore();
    const s = await store.getSettings();
    res.json({
      clinicName: s.clinicName,
      clinicAddress: s.clinicAddress,
      clinicPhone: s.clinicPhone,
      doctorDisplayName: s.doctorDisplayName,
      morningStart: s.morningStart,
      morningEnd: s.morningEnd,
      eveningStart: s.eveningStart,
      eveningEnd: s.eveningEnd,
      slotDurationMinutes: s.slotDurationMinutes,
      tokenPrefix: s.tokenPrefix,
    });
  } catch (err) {
    next(err);
  }
});

// Everything below is STRICTLY Doctor-only
router.use(requireRole('DOCTOR'));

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

const createStaffSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  phone: z.string().max(25).optional(),
});

const resetPasswordSchema = z.object({
  password: z.string().min(8).max(128),
});

router.get('/', async (_req, res, next) => {
  try {
    const store = getClinicStore();
    const settings = await store.getSettings();
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

router.patch('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings payload' });
      return;
    }
    const store = getClinicStore();
    const settings = await store.updateSettings(parsed.data);

    await store.createAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.name,
      userRole: 'DOCTOR',
      action: 'SETTINGS_UPDATED',
      entityType: 'CLINIC_SETTINGS',
      entityId: settings.id,
      details: 'Updated Savani Clinic configuration settings',
      ipAddress: req.ip,
    });

    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

router.get('/staff', async (_req, res, next) => {
  try {
    const store = getClinicStore();
    const staff = await store.listUsers('RECEPTIONIST');
    res.json({ staff });
  } catch (err) {
    next(err);
  }
});

router.post('/staff', async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = createStaffSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid receptionist details' });
      return;
    }
    const store = getClinicStore();
    const existing = await store.findUserByEmail(parsed.data.email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }

    const user = await store.createUser({
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash: hashPassword(parsed.data.password),
      role: 'RECEPTIONIST',
      phone: parsed.data.phone,
    });

    await store.createAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.name,
      userRole: 'DOCTOR',
      action: 'RECEPTIONIST_CREATED',
      entityType: 'USER',
      entityId: user.id,
      details: `Created receptionist account ${user.email}`,
      ipAddress: req.ip,
    });

    res.status(201).json({ user });
  } catch (err) {
    next(err);
  }
});

router.patch('/staff/:id/toggle-active', async (req: AuthenticatedRequest, res, next) => {
  try {
    const store = getClinicStore();
    const target = await store.findUserById(String(req.params.id));
    if (!target || target.role !== 'RECEPTIONIST') {
      res.status(404).json({ error: 'Receptionist account not found' });
      return;
    }
    const updated = await store.updateUser(target.id, { active: !target.active });

    await store.createAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.name,
      userRole: 'DOCTOR',
      action: updated?.active ? 'RECEPTIONIST_ENABLED' : 'RECEPTIONIST_DISABLED',
      entityType: 'USER',
      entityId: target.id,
      details: `${updated?.active ? 'Enabled' : 'Disabled'} receptionist ${target.email}`,
      ipAddress: req.ip,
    });

    res.json({ user: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/staff/:id/reset-password', async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Password must be at least 8 characters' });
      return;
    }
    const store = getClinicStore();
    const target = await store.findUserById(String(req.params.id));
    if (!target || target.role !== 'RECEPTIONIST') {
      res.status(404).json({ error: 'Receptionist account not found' });
      return;
    }
    await store.updateUser(target.id, { passwordHash: hashPassword(parsed.data.password) });

    await store.createAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.name,
      userRole: 'DOCTOR',
      action: 'RECEPTIONIST_PASSWORD_RESET',
      entityType: 'USER',
      entityId: target.id,
      details: `Reset credentials for receptionist ${target.email}`,
      ipAddress: req.ip,
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/audit-logs', async (req, res, next) => {
  try {
    const store = getClinicStore();
    const limit = Math.min(250, Math.max(10, Number(req.query.limit) || 100));
    const logs = await store.listAuditLogs(limit);
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});

// Explicit development/demo sample data loader (never auto-runs on production startup)
router.post('/seed-sample-data', async (req: AuthenticatedRequest, res, next) => {
  try {
    const store = getClinicStore();
    const existingPatients = await store.listPatients();
    if (existingPatients.length > 0) {
      res.status(409).json({ error: 'Sample data can only be loaded into an empty clinic database' });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const doctor = await store.getPrimaryDoctor();
    if (!doctor) {
      res.status(400).json({ error: 'Doctor profile missing' });
      return;
    }

    const p1 = await store.createPatient({
      fullName: 'Rahul Sharma',
      mobile: '+919825010001',
      age: 34,
      gender: 'MALE',
      address: 'Navrangpura, Ahmedabad',
      category: 'REGULAR',
    });
    const p2 = await store.createPatient({
      fullName: 'Priya Verma',
      mobile: '+919825010002',
      age: 29,
      gender: 'FEMALE',
      address: 'Satellite, Ahmedabad',
      category: 'GENERAL',
    });
    const p3 = await store.createPatient({
      fullName: 'Amit Patel',
      mobile: '+919825010003',
      age: 62,
      gender: 'MALE',
      address: 'Bodakdev, Ahmedabad',
      category: 'SENIOR_CITIZEN',
    });
    const p4 = await store.createPatient({
      fullName: 'Neha Singh',
      mobile: '+919825010004',
      age: 41,
      gender: 'FEMALE',
      address: 'Vastrapur, Ahmedabad',
      category: 'GENERAL',
    });

    await store.createAppointmentAtomic({
      patientId: p1.id,
      doctorId: doctor.id,
      date: today,
      timeSlot: '09:30',
      bookingSource: 'WHATSAPP',
      appointmentType: 'FOLLOW_UP',
      notes: 'Blood pressure follow-up',
      createdByUserId: req.authUser!.id,
    });
    await store.createAppointmentAtomic({
      patientId: p2.id,
      doctorId: doctor.id,
      date: today,
      timeSlot: '09:45',
      bookingSource: 'WHATSAPP',
      appointmentType: 'NEW_CONSULTATION',
      notes: 'Seasonal fever & cough',
      createdByUserId: req.authUser!.id,
    });
    await store.createAppointmentAtomic({
      patientId: p3.id,
      doctorId: doctor.id,
      date: today,
      timeSlot: '10:00',
      bookingSource: 'WALK_IN',
      appointmentType: 'CHECKUP',
      notes: 'Routine diabetes review',
      createdByUserId: req.authUser!.id,
    });
    await store.createAppointmentAtomic({
      patientId: p4.id,
      doctorId: doctor.id,
      date: today,
      timeSlot: '10:15',
      bookingSource: 'RECEPTIONIST',
      appointmentType: 'NEW_CONSULTATION',
      notes: 'Migraine evaluation',
      createdByUserId: req.authUser!.id,
    });

    const nextYear = new Date(Date.now() + 300 * 86400000).toISOString().slice(0, 10);
    await store.createMedicine({
      name: 'Paracetamol 650mg',
      genericName: 'Acetaminophen',
      manufacturer: 'Cipla Ltd',
      batchNumber: 'BCH-8841',
      purchasePrice: 18,
      sellingPrice: 32,
      availableStock: 120,
      minimumStock: 25,
      expiryDate: nextYear,
      supplierName: 'MedLine Distributors',
      unit: 'Strips',
    });
    await store.createMedicine({
      name: 'Amoxicillin + Clavulanate 625mg',
      genericName: 'Co-Amoxiclav',
      manufacturer: 'Sun Pharma',
      batchNumber: 'BCH-2094',
      purchasePrice: 95,
      sellingPrice: 148,
      availableStock: 45,
      minimumStock: 15,
      expiryDate: nextYear,
      supplierName: 'MedLine Distributors',
      unit: 'Strips',
    });
    await store.createMedicine({
      name: 'Pantoprazole 40mg',
      genericName: 'Pantoprazole Sodium',
      manufacturer: 'Torrent Pharma',
      batchNumber: 'BCH-5520',
      purchasePrice: 42,
      sellingPrice: 78,
      availableStock: 12,
      minimumStock: 20,
      expiryDate: nextYear,
      supplierName: 'Gujarat Pharma Supply',
      unit: 'Strips',
    });

    await store.createAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.name,
      userRole: 'DOCTOR',
      action: 'DEMO_DATA_LOADED',
      entityType: 'SYSTEM',
      details: 'Loaded sample patients, appointments, and pharmacy inventory',
      ipAddress: req.ip,
    });

    res.json({ ok: true, message: 'Sample clinic records loaded successfully' });
  } catch (err) {
    next(err);
  }
});

export default router;
