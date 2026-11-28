import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import type { AppointmentRecord, NotificationRecord, PatientBasic } from '../../shared/types';
import { getClinicStore } from '../db/index';
import { verifySessionToken } from '../utils/crypto';
import { AUTH_COOKIE_NAME } from '../constants';

let ioInstance: SocketIOServer | null = null;

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > -1) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      result[k] = v;
    }
  }
  return result;
}

export function initSocketServer(httpServer: HttpServer): SocketIOServer {
  ioInstance = new SocketIOServer(httpServer, {
    path: '/socket.io',
    cors: {
      origin: true,
      credentials: true,
    },
  });

  ioInstance.use(async (socket, next) => {
    try {
      const authToken = typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : undefined;
      const cookies = parseCookies(socket.handshake.headers.cookie);
      const token = authToken || cookies[AUTH_COOKIE_NAME];
      if (!token) {
        return next(new Error('Socket authentication required'));
      }
      const payload = verifySessionToken(token);
      if (!payload) {
        return next(new Error('Invalid or expired socket token'));
      }
      const store = getClinicStore();
      const user = await store.findUserById(payload.sub);
      if (!user || !user.active) {
        return next(new Error('User inactive or not found'));
      }
      socket.data.user = { id: user.id, name: user.name, role: user.role, email: user.email };
      next();
    } catch {
      next(new Error('Socket authentication error'));
    }
  });

  ioInstance.on('connection', async (socket) => {
    const user = socket.data.user as { id: string; name: string; role: 'DOCTOR' | 'RECEPTIONIST' };
    socket.join(`role:${user.role}`);
    socket.join(`user:${user.id}`);

    // Synchronize pending arrival notifications upon reconnect for Doctor
    if (user.role === 'DOCTOR') {
      try {
        const store = getClinicStore();
        const pendingArrivals = await store.listUnacknowledgedArrivals();
        socket.emit('doctor_pending_arrivals_sync', pendingArrivals);
      } catch {
        // ignore
      }
    }

    socket.on('doctor_acknowledge_receipt', (payload: { appointmentId?: string; notificationId?: string }) => {
      if (user.role !== 'DOCTOR') return;
      ioInstance?.to('role:RECEPTIONIST').emit('doctor_patient_received', {
        appointmentId: payload?.appointmentId,
        notificationId: payload?.notificationId,
        doctorName: user.name,
        timestamp: new Date().toISOString(),
      });
    });
  });

  return ioInstance;
}

export function getIO(): SocketIOServer | null {
  return ioInstance;
}

function sanitizeAppointmentForBroadcast(apt: AppointmentRecord): AppointmentRecord {
  // Appointments contain only scheduling/queue metadata (no diagnosis/private doctor notes)
  return apt;
}

export function emitNewAppointment(apt: AppointmentRecord): void {
  if (!ioInstance) return;
  const safe = sanitizeAppointmentForBroadcast(apt);
  ioInstance.to('role:DOCTOR').to('role:RECEPTIONIST').emit('new_appointment', safe);
  ioInstance.to('role:DOCTOR').to('role:RECEPTIONIST').emit('queue_updated', { date: apt.date, appointment: safe });
  if (apt.bookingSource === 'WHATSAPP') {
    ioInstance.to('role:DOCTOR').to('role:RECEPTIONIST').emit('whatsapp_booking_received', safe);
  }
}

export function emitAppointmentUpdated(apt: AppointmentRecord): void {
  if (!ioInstance) return;
  const safe = sanitizeAppointmentForBroadcast(apt);
  ioInstance.to('role:DOCTOR').to('role:RECEPTIONIST').emit('appointment_updated', safe);
  ioInstance.to('role:DOCTOR').to('role:RECEPTIONIST').emit('appointment_status_updated', safe);
  ioInstance.to('role:DOCTOR').to('role:RECEPTIONIST').emit('queue_updated', { date: apt.date, appointment: safe });
  if (apt.status === 'CANCELLED') {
    ioInstance.to('role:DOCTOR').to('role:RECEPTIONIST').emit('appointment_cancelled', safe);
  }
  if (apt.status === 'CALLED') {
    ioInstance.to('role:DOCTOR').to('role:RECEPTIONIST').emit('patient_called', safe);
  }
  if (apt.status === 'IN_CONSULTATION') {
    ioInstance.to('role:DOCTOR').to('role:RECEPTIONIST').emit('consultation_started', safe);
    ioInstance.to('role:DOCTOR').to('role:RECEPTIONIST').emit('doctor_consultation_started', safe);
  }
  if (apt.status === 'COMPLETED') {
    ioInstance.to('role:DOCTOR').to('role:RECEPTIONIST').emit('consultation_completed', safe);
    ioInstance.to('role:DOCTOR').to('role:RECEPTIONIST').emit('doctor_consultation_completed', safe);
  }
}

export function emitPatientSentToDoctor(apt: AppointmentRecord, notification: NotificationRecord): void {
  if (!ioInstance) return;
  const safe = sanitizeAppointmentForBroadcast(apt);
  ioInstance.to('role:DOCTOR').emit('patient_sent_to_doctor', { appointment: safe, notification });
  ioInstance.to('role:DOCTOR').emit('patient_notification_created', notification);
  ioInstance.to('role:DOCTOR').to('role:RECEPTIONIST').emit('appointment_status_updated', safe);
  ioInstance.to('role:DOCTOR').to('role:RECEPTIONIST').emit('queue_updated', { date: apt.date, appointment: safe });
  ioInstance.to('role:RECEPTIONIST').emit('doctor_patient_received', {
    appointmentId: apt.id,
    tokenDisplay: apt.tokenDisplay,
    patientName: apt.patientName,
    timestamp: apt.sentToDoctorAt,
  });
}

export function emitNotificationCreated(notification: NotificationRecord): void {
  if (!ioInstance) return;
  if (notification.targetRole === 'ALL') {
    ioInstance.to('role:DOCTOR').to('role:RECEPTIONIST').emit('notification_received', notification);
  } else {
    ioInstance.to(`role:${notification.targetRole}`).emit('notification_received', notification);
  }
}

export function emitNotificationAcknowledged(notification: NotificationRecord): void {
  if (!ioInstance) return;
  ioInstance.to('role:DOCTOR').emit('patient_notification_acknowledged', notification);
}

export function emitPatientRegistered(patient: PatientBasic): void {
  if (!ioInstance) return;
  ioInstance.to('role:DOCTOR').to('role:RECEPTIONIST').emit('patient_registered', patient);
}

export function emitPatientDeleted(patientId: string): void {
  if (!ioInstance) return;
  ioInstance.to('role:DOCTOR').to('role:RECEPTIONIST').emit('patient_deleted', { patientId });
}

export function emitWhatsAppMessageReceived(message: unknown): void {
  if (!ioInstance) return;
  ioInstance.to('role:DOCTOR').emit('whatsapp_message_received', message);
}

