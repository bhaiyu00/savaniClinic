import { Router } from 'express';
import { z } from 'zod';
import { getClinicStore } from '../db/index.js';
import { authenticateRequest, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { emitAppointmentUpdated, emitNotificationCreated } from '../realtime/socket.js';

const router = Router();
router.use(authenticateRequest);
router.use(requireRole('DOCTOR')); // Strictly Doctor-only!

const prescribedMedSchema = z.object({
  medicineId: z.string().optional(),
  medicineName: z.string().min(1),
  dosage: z.string().min(1),
  frequency: z.string().min(1),
  duration: z.string().min(1),
  instructions: z.string().optional(),
});

const saveConsultationSchema = z.object({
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

router.get('/appointment/:appointmentId', async (req, res, next) => {
  try {
    const store = getClinicStore();
    const appointment = await store.findAppointmentById(String(req.params.appointmentId));
    if (!appointment) {
      res.status(404).json({ error: 'Appointment not found' });
      return;
    }
    const [patient, existingConsultation, previousConsultations, previousPrescriptions, settings, consultationPayments] =
      await Promise.all([
        store.findPatientById(appointment.patientId),
        store.findConsultationByAppointment(appointment.id),
        store.listConsultationsByPatient(appointment.patientId),
        store.listPrescriptions({ patientId: appointment.patientId }),
        store.getSettings(),
        store.listPayments({ category: 'CONSULTATION' }),
      ]);

    const payment = existingConsultation
      ? consultationPayments.find((p) => p.referenceId === existingConsultation.id) || null
      : null;

    res.json({
      appointment,
      patient,
      consultation: existingConsultation,
      payment,
      previousConsultations: previousConsultations.filter((c) => c.appointmentId !== appointment.id),
      previousPrescriptions,
      defaultConsultationFee: settings.defaultConsultationFee,
      clinicSettings: settings,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = saveConsultationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid consultation payload' });
      return;
    }

    const store = getClinicStore();
    const result = await store.saveConsultationAtomic({
      ...parsed.data,
      doctorId: req.authUser!.id,
    });

    emitAppointmentUpdated(result.appointment);

    if (parsed.data.status === 'COMPLETED') {
      const notif = await store.createNotification({
        targetRole: 'RECEPTIONIST',
        type: 'CONSULTATION_COMPLETED',
        title: 'Consultation Completed',
        message: `${req.authUser!.name} completed consultation for ${result.appointment.patientName} (${result.appointment.tokenDisplay}).`,
        appointmentId: result.appointment.id,
        patientId: result.appointment.patientId,
        patientName: result.appointment.patientName,
        tokenDisplay: result.appointment.tokenDisplay,
      });
      emitNotificationCreated(notif);
    }

    await store.createAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.name,
      userRole: 'DOCTOR',
      action: parsed.data.status === 'COMPLETED' ? 'CONSULTATION_COMPLETED' : 'CONSULTATION_DRAFT_SAVED',
      entityType: 'CONSULTATION',
      entityId: result.consultation.id,
      details: `${parsed.data.status === 'COMPLETED' ? 'Completed' : 'Saved draft'} consultation for ${result.appointment.patientName}`,
      ipAddress: req.ip,
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
