import { Router } from 'express';
import { z } from 'zod';
import { getClinicStore } from '../db/index.js';
import { authenticateRequest, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { emitPatientRegistered } from '../realtime/socket.js';
import type { PatientCategory } from '../../shared/types.js';

const router = Router();
router.use(authenticateRequest);

const createPatientSchema = z.object({
  fullName: z.string().min(2).max(120),
  mobile: z.string().min(7).max(20),
  age: z.coerce.number().int().min(0).max(130),
  dateOfBirth: z.string().optional(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
  address: z.string().max(300).default(''),
  category: z.enum(['GENERAL', 'REGULAR', 'SENIOR_CITIZEN', 'PEDIATRIC', 'PRIORITY']).optional(),
});

const updatePatientSchema = createPatientSchema.partial();

const mergeSchema = z.object({
  primaryId: z.string().min(1),
  duplicateId: z.string().min(1),
});

router.get('/', requireRole('DOCTOR', 'RECEPTIONIST'), async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const category = typeof req.query.category === 'string' && req.query.category ? (req.query.category as PatientCategory) : undefined;
    const store = getClinicStore();
    const patients = await store.listPatients(search, category);
    res.json({ patients });
  } catch (err) {
    next(err);
  }
});

router.get('/lookup-mobile/:mobile', requireRole('DOCTOR', 'RECEPTIONIST'), async (req, res, next) => {
  try {
    const store = getClinicStore();
    const patient = await store.findPatientByMobile(String(req.params.mobile));
    res.json({ patient });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requireRole('DOCTOR', 'RECEPTIONIST'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const store = getClinicStore();
    const patient = await store.findPatientById(String(req.params.id));
    if (!patient) {
      res.status(404).json({ error: 'Patient not found' });
      return;
    }

    const appointments = await store.listAppointments({ patientId: patient.id });

    // STRICT RBAC: Receptionist NEVER receives confidential medical history, consultations, diagnosis, or prescriptions
    if (req.authUser!.role === 'RECEPTIONIST') {
      res.json({
        patient,
        appointments,
      });
      return;
    }

    // Doctor receives full chronological medical history & prescriptions
    const [consultations, prescriptions] = await Promise.all([
      store.listConsultationsByPatient(patient.id),
      store.listPrescriptions({ patientId: patient.id }),
    ]);

    res.json({
      patient,
      appointments,
      consultations,
      prescriptions,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireRole('DOCTOR', 'RECEPTIONIST'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = createPatientSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid patient details' });
      return;
    }
    const store = getClinicStore();
    const patient = await store.createPatient(parsed.data);

    emitPatientRegistered(patient);
    await store.createAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.name,
      userRole: req.authUser!.role,
      action: 'PATIENT_REGISTERED',
      entityType: 'PATIENT',
      entityId: patient.id,
      details: `Registered patient ${patient.fullName} (${patient.patientCode})`,
      ipAddress: req.ip,
    });

    res.status(201).json({ patient });
  } catch (err: any) {
    if (err?.message?.includes('already exists')) {
      res.status(409).json({ error: err.message });
      return;
    }
    next(err);
  }
});

router.patch('/:id', requireRole('DOCTOR', 'RECEPTIONIST'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = updatePatientSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update data' });
      return;
    }
    const store = getClinicStore();
    const updated = await store.updatePatient(String(req.params.id), parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Patient not found' });
      return;
    }

    await store.createAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.name,
      userRole: req.authUser!.role,
      action: 'PATIENT_UPDATED',
      entityType: 'PATIENT',
      entityId: updated.id,
      details: `Updated profile for ${updated.fullName} (${updated.patientCode})`,
      ipAddress: req.ip,
    });

    res.json({ patient: updated });
  } catch (err) {
    next(err);
  }
});

// Doctor-only duplicate patient merge
router.post('/merge', requireRole('DOCTOR'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = mergeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Both primaryId and duplicateId are required' });
      return;
    }
    const store = getClinicStore();
    const merged = await store.mergePatientsAtomic(parsed.data.primaryId, parsed.data.duplicateId);

    await store.createAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.name,
      userRole: req.authUser!.role,
      action: 'PATIENTS_MERGED',
      entityType: 'PATIENT',
      entityId: merged.id,
      details: `Merged duplicate patient ${parsed.data.duplicateId} into ${merged.patientCode}`,
      ipAddress: req.ip,
    });

    res.json({ patient: merged });
  } catch (err: any) {
    if (err?.message?.includes('not found') || err?.message?.includes('Cannot merge')) {
      res.status(400).json({ error: err.message });
      return;
    }
    next(err);
  }
});

export default router;
