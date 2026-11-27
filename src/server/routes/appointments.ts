import { Router } from 'express';
import { z } from 'zod';
import { generateAvailableSlotsForDate, getClinicStore } from '../db/index.js';
import { authenticateRequest, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import {
  emitAppointmentUpdated,
  emitNewAppointment,
  emitNotificationCreated,
  emitPatientRegistered,
  emitPatientSentToDoctor,
} from '../realtime/socket.js';
import type { AppointmentStatus, BookingSource } from '../../shared/types.js';

const router = Router();
router.use(authenticateRequest);

const createAppointmentSchema = z.object({
  patientId: z.string().optional(),
  newPatient: z
    .object({
      fullName: z.string().min(2).max(120),
      mobile: z.string().min(7).max(20),
      age: z.coerce.number().int().min(0).max(130),
      gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
      address: z.string().max(300).default(''),
      category: z.enum(['GENERAL', 'REGULAR', 'SENIOR_CITIZEN', 'PEDIATRIC', 'PRIORITY']).optional(),
    })
    .optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeSlot: z.string().regex(/^\d{2}:\d{2}$/),
  bookingSource: z.enum(['WHATSAPP', 'WALK_IN', 'RECEPTIONIST']).default('WALK_IN'),
  appointmentType: z.enum(['NEW_CONSULTATION', 'FOLLOW_UP', 'EMERGENCY', 'CHECKUP']).default('NEW_CONSULTATION'),
  notes: z.string().max(500).optional(),
});

const statusSchema = z.object({
  status: z.enum(['WAITING', 'CALLED', 'SENT_TO_DOCTOR', 'IN_CONSULTATION', 'COMPLETED', 'CANCELLED', 'NO_SHOW']),
});

const rescheduleSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeSlot: z.string().regex(/^\d{2}:\d{2}$/),
});

router.get('/slots', requireRole('DOCTOR', 'RECEPTIONIST'), async (req, res, next) => {
  try {
    const date = typeof req.query.date === 'string' && req.query.date ? req.query.date : new Date().toISOString().slice(0, 10);
    const store = getClinicStore();
    const doctor = await store.getPrimaryDoctor();
    if (!doctor) {
      res.status(400).json({ error: 'No active doctor profile configured' });
      return;
    }
    const availableSlots = await generateAvailableSlotsForDate(store, date, doctor.id);
    const bookedSlots = await store.getBookedSlots(date, doctor.id);
    res.json({ date, doctorId: doctor.id, doctorName: doctor.name, availableSlots, bookedSlots });
  } catch (err) {
    next(err);
  }
});

router.get('/stats', requireRole('DOCTOR', 'RECEPTIONIST'), async (req, res, next) => {
  try {
    const date = typeof req.query.date === 'string' && req.query.date ? req.query.date : new Date().toISOString().slice(0, 10);
    const store = getClinicStore();
    const stats = await store.getDailyStats(date);
    res.json({ stats });
  } catch (err) {
    next(err);
  }
});

router.get('/', requireRole('DOCTOR', 'RECEPTIONIST'), async (req, res, next) => {
  try {
    const store = getClinicStore();
    const appointments = await store.listAppointments({
      date: typeof req.query.date === 'string' && req.query.date ? req.query.date : undefined,
      status: typeof req.query.status === 'string' && req.query.status ? (req.query.status as AppointmentStatus) : undefined,
      source: typeof req.query.source === 'string' && req.query.source ? (req.query.source as BookingSource) : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
    });
    res.json({ appointments });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireRole('DOCTOR', 'RECEPTIONIST'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = createAppointmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid appointment request' });
      return;
    }

    const data = parsed.data;
    const store = getClinicStore();
    const doctor = await store.getPrimaryDoctor();
    if (!doctor) {
      res.status(400).json({ error: 'No active doctor profile configured' });
      return;
    }

    let patientId = data.patientId;
    if (!patientId && data.newPatient) {
      const existing = await store.findPatientByMobile(data.newPatient.mobile);
      if (existing) {
        patientId = existing.id;
      } else {
        const createdPatient = await store.createPatient(data.newPatient);
        patientId = createdPatient.id;
        emitPatientRegistered(createdPatient);
      }
    }

    if (!patientId) {
      res.status(400).json({ error: 'Please select an existing patient or provide new patient details' });
      return;
    }

    const appointment = await store.createAppointmentAtomic({
      patientId,
      doctorId: doctor.id,
      date: data.date,
      timeSlot: data.timeSlot,
      bookingSource: data.bookingSource,
      appointmentType: data.appointmentType,
      notes: data.notes,
      createdByUserId: req.authUser!.id,
    });

    emitNewAppointment(appointment);

    const notifType = data.bookingSource === 'WALK_IN' ? 'WALK_IN_REGISTERED' : 'WHATSAPP_BOOKING';
    if (data.bookingSource === 'WALK_IN' || data.bookingSource === 'RECEPTIONIST') {
      const notif = await store.createNotification({
        targetRole: 'DOCTOR',
        type: 'WALK_IN_REGISTERED',
        title: data.bookingSource === 'WALK_IN' ? 'New Walk-in Patient' : 'New Appointment Scheduled',
        message: `${appointment.patientName} (${appointment.tokenDisplay}) registered for ${appointment.date} at ${appointment.timeSlot}.`,
        appointmentId: appointment.id,
        patientId: appointment.patientId,
        patientCode: appointment.patientCode,
        patientName: appointment.patientName,
        patientMobile: appointment.patientMobile,
        tokenDisplay: appointment.tokenDisplay,
        appointmentTime: appointment.timeSlot,
        bookingSource: appointment.bookingSource,
      });
      emitNotificationCreated(notif);
    } else if (notifType === 'WHATSAPP_BOOKING') {
      const notif = await store.createNotification({
        targetRole: 'ALL',
        type: 'WHATSAPP_BOOKING',
        title: 'New WhatsApp Booking',
        message: `${appointment.patientName} (${appointment.tokenDisplay}) scheduled for ${appointment.date} at ${appointment.timeSlot}.`,
        appointmentId: appointment.id,
        patientId: appointment.patientId,
        patientCode: appointment.patientCode,
        patientName: appointment.patientName,
        tokenDisplay: appointment.tokenDisplay,
        appointmentTime: appointment.timeSlot,
        bookingSource: appointment.bookingSource,
      });
      emitNotificationCreated(notif);
    }

    await store.createAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.name,
      userRole: req.authUser!.role,
      action: 'APPOINTMENT_CREATED',
      entityType: 'APPOINTMENT',
      entityId: appointment.id,
      details: `Booked ${appointment.appointmentCode} (${appointment.tokenDisplay}) via ${appointment.bookingSource} for ${appointment.patientName}`,
      ipAddress: req.ip,
    });

    res.status(201).json({ appointment });
  } catch (err: any) {
    if (err?.message?.includes('already booked') || err?.message?.includes('capacity') || err?.message?.includes('not found')) {
      res.status(409).json({ error: err.message });
      return;
    }
    next(err);
  }
});

// Critical Interconnected Workflow: Receptionist -> "Send to Doctor"
router.post('/:id/send-to-doctor', requireRole('RECEPTIONIST', 'DOCTOR'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const store = getClinicStore();
    const { appointment, notification } = await store.sendPatientToDoctorAtomic(
      String(req.params.id),
      req.authUser!.id,
      req.authUser!.name
    );

    await store.createAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.name,
      userRole: req.authUser!.role,
      action: 'PATIENT_SENT_TO_DOCTOR',
      entityType: 'APPOINTMENT',
      entityId: appointment.id,
      details: `${req.authUser!.name} sent ${appointment.patientName} (${appointment.tokenDisplay}) to doctor`,
      ipAddress: req.ip,
    });

    emitPatientSentToDoctor(appointment, notification);
    res.json({ appointment, notification });
  } catch (err: any) {
    if (
      err?.message?.includes('already been sent') ||
      err?.message?.includes('already') ||
      err?.message?.includes('Cannot send') ||
      err?.message?.includes('concurrently')
    ) {
      res.status(409).json({ error: err.message });
      return;
    }
    if (err?.message?.includes('not found') || err?.message?.includes('not registered')) {
      res.status(404).json({ error: err.message });
      return;
    }
    next(err);
  }
});

router.patch('/:id/status', requireRole('DOCTOR', 'RECEPTIONIST'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = statusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }

    const newStatus = parsed.data.status;
    if (req.authUser!.role === 'RECEPTIONIST' && (newStatus === 'COMPLETED' || newStatus === 'IN_CONSULTATION')) {
      res.status(403).json({ error: 'Only the doctor can start or complete a medical consultation' });
      return;
    }

    const store = getClinicStore();
    const updated = await store.updateAppointmentStatusAtomic(String(req.params.id), newStatus, {
      userId: req.authUser!.id,
      userName: req.authUser!.name,
      role: req.authUser!.role,
    });

    emitAppointmentUpdated(updated);

    if (newStatus === 'CALLED' && req.authUser!.role === 'DOCTOR') {
      const notif = await store.createNotification({
        targetRole: 'RECEPTIONIST',
        type: 'DOCTOR_CALLED_PATIENT',
        title: 'Doctor Called Next Patient',
        message: `${req.authUser!.name} called ${updated.patientName} (${updated.tokenDisplay}).`,
        appointmentId: updated.id,
        patientId: updated.patientId,
        patientName: updated.patientName,
        tokenDisplay: updated.tokenDisplay,
      });
      emitNotificationCreated(notif);
    } else if (newStatus === 'IN_CONSULTATION' && req.authUser!.role === 'DOCTOR') {
      const notif = await store.createNotification({
        targetRole: 'RECEPTIONIST',
        type: 'CONSULTATION_STARTED',
        title: 'Consultation Started',
        message: `${req.authUser!.name} started consultation for ${updated.patientName} (${updated.tokenDisplay}).`,
        appointmentId: updated.id,
        patientId: updated.patientId,
        patientName: updated.patientName,
        tokenDisplay: updated.tokenDisplay,
      });
      emitNotificationCreated(notif);
    } else if (newStatus === 'COMPLETED' && req.authUser!.role === 'DOCTOR') {
      const notif = await store.createNotification({
        targetRole: 'RECEPTIONIST',
        type: 'CONSULTATION_COMPLETED',
        title: 'Consultation Completed',
        message: `${updated.patientName} (${updated.tokenDisplay}) consultation is completed.`,
        appointmentId: updated.id,
        patientId: updated.patientId,
        patientName: updated.patientName,
        tokenDisplay: updated.tokenDisplay,
      });
      emitNotificationCreated(notif);
    } else if (newStatus === 'CANCELLED') {
      const notif = await store.createNotification({
        targetRole: req.authUser!.role === 'DOCTOR' ? 'RECEPTIONIST' : 'DOCTOR',
        type: 'APPOINTMENT_CANCELLED',
        title: 'Appointment Cancelled',
        message: `${updated.patientName} (${updated.tokenDisplay}) was cancelled by ${req.authUser!.name}.`,
        appointmentId: updated.id,
        patientId: updated.patientId,
        patientName: updated.patientName,
        tokenDisplay: updated.tokenDisplay,
      });
      emitNotificationCreated(notif);
    }

    await store.createAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.name,
      userRole: req.authUser!.role,
      action: 'APPOINTMENT_STATUS_UPDATED',
      entityType: 'APPOINTMENT',
      entityId: updated.id,
      details: `Changed status of ${updated.appointmentCode} (${updated.tokenDisplay}) to ${updated.status}`,
      ipAddress: req.ip,
    });

    res.json({ appointment: updated });
  } catch (err: any) {
    if (err?.message?.includes('Only the doctor') || err?.message?.includes('Cannot alter')) {
      res.status(403).json({ error: err.message });
      return;
    }
    if (err?.message?.includes('not found')) {
      res.status(404).json({ error: err.message });
      return;
    }
    next(err);
  }
});

router.patch('/:id/reschedule', requireRole('DOCTOR', 'RECEPTIONIST'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = rescheduleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid date and time slot are required' });
      return;
    }

    const store = getClinicStore();
    const updated = await store.rescheduleAppointmentAtomic(String(req.params.id), parsed.data.date, parsed.data.timeSlot);
    emitAppointmentUpdated(updated);

    const notif = await store.createNotification({
      targetRole: 'ALL',
      type: 'APPOINTMENT_RESCHEDULED',
      title: 'Appointment Rescheduled',
      message: `${updated.patientName} rescheduled to ${updated.date} at ${updated.timeSlot} (${updated.tokenDisplay}).`,
      appointmentId: updated.id,
      patientId: updated.patientId,
      patientName: updated.patientName,
      tokenDisplay: updated.tokenDisplay,
    });
    emitNotificationCreated(notif);

    await store.createAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.name,
      userRole: req.authUser!.role,
      action: 'APPOINTMENT_RESCHEDULED',
      entityType: 'APPOINTMENT',
      entityId: updated.id,
      details: `Rescheduled ${updated.appointmentCode} to ${updated.date} ${updated.timeSlot}`,
      ipAddress: req.ip,
    });

    res.json({ appointment: updated });
  } catch (err: any) {
    if (err?.message?.includes('already booked') || err?.message?.includes('Cannot reschedule')) {
      res.status(409).json({ error: err.message });
      return;
    }
    next(err);
  }
});

export default router;
