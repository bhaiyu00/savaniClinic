import { GoogleGenAI, Type } from '@google/genai';
import axios from 'axios';
import type { AppointmentRecord, WhatsAppMessageRecord } from '../../shared/types.js';
import { generateAvailableSlotsForDate, getClinicStore } from '../db/index.js';
import {
  emitAppointmentUpdated,
  emitNewAppointment,
  emitNotificationCreated,
  emitPatientRegistered,
  emitWhatsAppMessageReceived,
} from '../realtime/socket.js';
import { cleanEnvSecret, generateId } from '../utils/crypto.js';

function getGeminiClient(): GoogleGenAI {
  const apiKey = cleanEnvSecret(process.env.GEMINI_API_KEY);
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in Settings -> Secrets');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function isWhatsAppConfigured(): boolean {
  return Boolean(
    cleanEnvSecret(process.env.WHATSAPP_ACCESS_TOKEN) &&
      cleanEnvSecret(process.env.WHATSAPP_PHONE_NUMBER_ID) &&
      cleanEnvSecret(process.env.WHATSAPP_VERIFY_TOKEN) &&
      cleanEnvSecret(process.env.WHATSAPP_APP_SECRET)
  );
}

export async function sendWhatsAppCloudMessage(
  toPhone: string,
  text: string,
  meta?: { patientId?: string; appointmentId?: string; aiIntent?: string }
): Promise<WhatsAppMessageRecord> {
  const store = getClinicStore();
  const accessToken = cleanEnvSecret(process.env.WHATSAPP_ACCESS_TOKEN);
  const phoneNumberId = cleanEnvSecret(process.env.WHATSAPP_PHONE_NUMBER_ID);

  let wamid = `out_${generateId('wa')}`;
  let deliveryStatus: WhatsAppMessageRecord['deliveryStatus'] = 'SENT';
  let errorMessage: string | undefined;

  if (accessToken && phoneNumberId) {
    const url = `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`;
    let lastErr: unknown;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await axios.post(
          url,
          {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: toPhone.replace(/[^\d]/g, ''),
            type: 'text',
            text: { preview_url: false, body: text },
          },
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            timeout: 10000,
          }
        );
        const returnedId = res.data?.messages?.[0]?.id;
        if (returnedId) wamid = returnedId;
        deliveryStatus = 'SENT';
        errorMessage = undefined;
        lastErr = undefined;
        break;
      } catch (err: any) {
        lastErr = err;
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt - 1)));
        }
      }
    }

    if (lastErr) {
      deliveryStatus = 'FAILED';
      errorMessage =
        (lastErr as any)?.response?.data?.error?.message ||
        (lastErr instanceof Error ? lastErr.message : 'WhatsApp Cloud API request failed');
    }
  } else {
    deliveryStatus = 'FAILED';
    errorMessage = 'WHATSAPP_ACCESS_TOKEN or WHATSAPP_PHONE_NUMBER_ID not configured';
  }

  const saved = await store.createWhatsAppMessage({
    wamid,
    fromPhone: phoneNumberId || 'SAVANI_CLINIC_BOT',
    toPhone,
    direction: 'OUTBOUND',
    messageText: text,
    deliveryStatus,
    patientId: meta?.patientId,
    appointmentId: meta?.appointmentId,
    aiIntent: meta?.aiIntent,
    errorMessage,
  });
  emitWhatsAppMessageReceived(saved);
  return saved;
}

interface AiBotDecision {
  intent: 'GREETING' | 'CHECK_AVAILABILITY' | 'BOOK_APPOINTMENT' | 'RESCHEDULE_APPOINTMENT' | 'CANCEL_APPOINTMENT' | 'GENERAL_QUERY';
  patientName?: string;
  age?: number;
  gender?: 'MALE' | 'FEMALE' | 'OTHER';
  requestedDate?: string;
  requestedTimeSlot?: string;
  appointmentType?: 'NEW_CONSULTATION' | 'FOLLOW_UP' | 'CHECKUP';
  replyMessage: string;
}

export async function processInboundWhatsAppMessage(params: {
  wamid: string;
  fromPhone: string;
  messageText: string;
  profileName?: string;
  isTest?: boolean;
}): Promise<{
  inbound: WhatsAppMessageRecord;
  outbound?: WhatsAppMessageRecord;
  appointment?: AppointmentRecord;
  intent: string;
}> {
  const store = getClinicStore();

  // Duplicate message prevention
  const duplicate = await store.findWhatsAppMessageByWamid(params.wamid);
  if (duplicate) {
    throw new Error(`Duplicate WhatsApp message ignored: ${params.wamid}`);
  }

  const settings = await store.getSettings();
  const doctor = await store.getPrimaryDoctor();
  if (!doctor) {
    throw new Error('No active doctor profile configured for booking');
  }

  const existingPatient = await store.findPatientByMobile(params.fromPhone);
  const recentHistory = await store.getRecentWhatsAppConversation(params.fromPhone, 12);

  const upcomingDates = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() + i * 86400000);
    return {
      dateStr: d.toISOString().slice(0, 10),
      dayLabel: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString('en-US', { weekday: 'short' }),
    };
  });

  const [slotLists, patientAppointments] = await Promise.all([
    Promise.all(upcomingDates.map((d) => generateAvailableSlotsForDate(store, d.dateStr, doctor.id))),
    existingPatient ? store.listAppointments({ patientId: existingPatient.id }) : Promise.resolve([]),
  ]);

  const todayStr = upcomingDates[0].dateStr;
  const activePatientAppointments = patientAppointments.filter((a) => !['CANCELLED', 'NO_SHOW', 'COMPLETED'].includes(a.status));

  const inbound = await store.createWhatsAppMessage({
    wamid: params.wamid,
    fromPhone: params.fromPhone,
    toPhone: process.env.WHATSAPP_PHONE_NUMBER_ID || 'SAVANI_CLINIC_BOT',
    direction: 'INBOUND',
    messageText: params.messageText,
    deliveryStatus: 'RECEIVED',
    patientId: existingPatient?.id,
  });
  emitWhatsAppMessageReceived(inbound);

  if (!params.isTest && !settings.whatsappAutoReplyEnabled) {
    return { inbound, intent: 'AUTO_REPLY_DISABLED' };
  }

  const scheduleSummary = upcomingDates
    .map((d, idx) => {
      const slots = slotLists[idx];
      return `- ${d.dayLabel} (${d.dateStr}): ${slots.length > 0 ? slots.slice(0, 16).join(', ') : 'Closed / No slots available'}`;
    })
    .join('\n');

  const ai = getGeminiClient();
  const systemPrompt = `You are the official WhatsApp AI Receptionist for ${settings.clinicName} (${settings.doctorDisplayName}, ${settings.doctorQualification}).
Current clinic date (YYYY-MM-DD): ${todayStr}
Clinic Timings: Morning ${settings.morningStart}-${settings.morningEnd}, Evening ${settings.eveningStart}-${settings.eveningEnd}.
Consultation Fee: INR ${settings.defaultConsultationFee}.

Known Patient Record for this WhatsApp number (${params.fromPhone}):
${
  existingPatient
    ? `Registered Patient: ${existingPatient.fullName} (ID: ${existingPatient.patientCode}, Age: ${existingPatient.age}, Gender: ${existingPatient.gender})`
    : `Unregistered new patient${params.profileName ? ` (WhatsApp display name: ${params.profileName})` : ''}.`
}

Active Upcoming Appointments for this patient:
${
  activePatientAppointments.length > 0
    ? activePatientAppointments.map((a) => `- ${a.appointmentCode} on ${a.date} at ${a.timeSlot} (Token ${a.tokenDisplay}, Status: ${a.status})`).join('\n')
    : 'None'
}

Real-Time Available Slots (Next 7 Days):
${scheduleSummary}

Conversation & Booking Rules:
1. When the patient greets ("Hi", "Hello", etc.), reply warmly from ${settings.clinicName}, mention ${settings.doctorDisplayName}, and ask how you can help (book, reschedule, or cancel an appointment). You may share a few available slots for today/tomorrow right away to make booking easy.
2. Only offer slots from the real available slots list above (24-hour HH:mm format). If they ask for a date beyond 7 days, ask for the YYYY-MM-DD date or offer one of the next 7 open days.
3. For unregistered new patients: politely collect their Full Name, Age, and Gender (if not already in the conversation history) AND their preferred Date & Time Slot before setting intent = BOOK_APPOINTMENT.
4. Set intent = BOOK_APPOINTMENT ONLY when you have: patientName (or existing patient), requestedDate (YYYY-MM-DD), AND requestedTimeSlot (exact HH:mm from available slots). Include age and gender when provided.
5. If an existing patient asks to reschedule an active appointment and specifies a valid new date/slot, set intent = RESCHEDULE_APPOINTMENT with requestedDate and requestedTimeSlot.
6. If an existing patient asks to cancel their active appointment, set intent = CANCEL_APPOINTMENT.
7. Keep replyMessage warm, concise, easy to read on WhatsApp, and never invent fake slots or token numbers.`;

  const conversationTranscript = recentHistory
    .map((m) => `${m.direction === 'INBOUND' ? 'Patient' : 'Clinic Bot'}: ${m.messageText}`)
    .join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `${conversationTranscript ? `Recent conversation:\n${conversationTranscript}\n\n` : ''}Latest patient message: ${params.messageText}`,
    config: {
      systemInstruction: systemPrompt,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          intent: {
            type: Type.STRING,
            description:
              'One of GREETING, CHECK_AVAILABILITY, BOOK_APPOINTMENT, RESCHEDULE_APPOINTMENT, CANCEL_APPOINTMENT, GENERAL_QUERY',
          },
          patientName: { type: Type.STRING, description: 'Full name of patient if provided' },
          age: { type: Type.INTEGER, description: 'Patient age if provided' },
          gender: { type: Type.STRING, description: 'MALE, FEMALE, or OTHER if provided' },
          requestedDate: { type: Type.STRING, description: 'YYYY-MM-DD date' },
          requestedTimeSlot: { type: Type.STRING, description: 'HH:mm 24-hour slot' },
          appointmentType: { type: Type.STRING, description: 'NEW_CONSULTATION, FOLLOW_UP, or CHECKUP' },
          replyMessage: { type: Type.STRING, description: 'Helpful WhatsApp reply to send to the patient' },
        },
        required: ['intent', 'replyMessage'],
      },
    },
  });

  let parsed: AiBotDecision = {
    intent: 'GENERAL_QUERY',
    replyMessage: `Hello! Welcome to ${settings.clinicName}. How can we assist you today?`,
  };
  try {
    const rawText = (response.text ?? '{}').trim().replace(/^```json\s*/i, '').replace(/```$/, '').trim();
    parsed = JSON.parse(rawText) as AiBotDecision;
  } catch {
    // Fallback to raw text if model returned plain text
    if (response.text?.trim()) {
      parsed.replyMessage = response.text.trim();
    }
  }
  let replyText = parsed.replyMessage || `Hello! Welcome to ${settings.clinicName}. How can we assist you today?`;
  let bookedAppointment: AppointmentRecord | undefined;
  let patientRecord = existingPatient;

  if (parsed.intent === 'BOOK_APPOINTMENT' && parsed.requestedDate && parsed.requestedTimeSlot) {
    const slotsForDate = await generateAvailableSlotsForDate(store, parsed.requestedDate, doctor.id);
    if (!slotsForDate.includes(parsed.requestedTimeSlot)) {
      replyText = `Sorry, ${parsed.requestedTimeSlot} on ${parsed.requestedDate} is not available. Available slots: ${
        slotsForDate.length > 0 ? slotsForDate.slice(0, 8).join(', ') : 'None left on this date'
      }. Please pick one of these slots.`;
    } else {
      if (!patientRecord) {
        const resolvedName = (parsed.patientName || params.profileName || '').trim();
        if (!resolvedName) {
          replyText = `I would be happy to book ${parsed.requestedTimeSlot} on ${parsed.requestedDate} for you. Could you please share your full name and age?`;
        } else {
          patientRecord = await store.createPatient({
            fullName: resolvedName,
            mobile: params.fromPhone,
            age: parsed.age && parsed.age > 0 ? parsed.age : 30,
            gender: parsed.gender || 'OTHER',
            address: 'Registered via WhatsApp',
            category: 'GENERAL',
          });
          emitPatientRegistered(patientRecord);
        }
      }

      if (patientRecord) {
        bookedAppointment = await store.createAppointmentAtomic({
          patientId: patientRecord.id,
          doctorId: doctor.id,
          date: parsed.requestedDate,
          timeSlot: parsed.requestedTimeSlot,
          bookingSource: 'WHATSAPP',
          appointmentType: parsed.appointmentType || 'NEW_CONSULTATION',
          notes: 'Booked via Savani Clinic WhatsApp AI Assistant',
        });

        emitNewAppointment(bookedAppointment);

        const docNotif = await store.createNotification({
          targetRole: 'DOCTOR',
          type: 'WHATSAPP_BOOKING',
          title: 'New WhatsApp Appointment',
          message: `${patientRecord.fullName} booked ${bookedAppointment.date} at ${bookedAppointment.timeSlot} (${bookedAppointment.tokenDisplay}) via WhatsApp.`,
          appointmentId: bookedAppointment.id,
          patientId: patientRecord.id,
          patientCode: patientRecord.patientCode,
          patientName: patientRecord.fullName,
          patientMobile: patientRecord.mobile,
          tokenDisplay: bookedAppointment.tokenDisplay,
          appointmentTime: bookedAppointment.timeSlot,
          bookingSource: 'WHATSAPP',
        });
        const recNotif = await store.createNotification({
          targetRole: 'RECEPTIONIST',
          type: 'WHATSAPP_BOOKING',
          title: 'New WhatsApp Booking',
          message: `${patientRecord.fullName} booked ${bookedAppointment.date} at ${bookedAppointment.timeSlot} (${bookedAppointment.tokenDisplay}) via WhatsApp.`,
          appointmentId: bookedAppointment.id,
          patientId: patientRecord.id,
          patientCode: patientRecord.patientCode,
          patientName: patientRecord.fullName,
          patientMobile: patientRecord.mobile,
          tokenDisplay: bookedAppointment.tokenDisplay,
          appointmentTime: bookedAppointment.timeSlot,
          bookingSource: 'WHATSAPP',
        });
        emitNotificationCreated(docNotif);
        emitNotificationCreated(recNotif);

        await store.createAuditLog({
          userName: 'WhatsApp AI Bot',
          userRole: 'WHATSAPP_BOT',
          action: 'WHATSAPP_APPOINTMENT_CREATED',
          entityType: 'APPOINTMENT',
          entityId: bookedAppointment.id,
          details: `Booked ${bookedAppointment.appointmentCode} (${bookedAppointment.tokenDisplay}) for ${patientRecord.fullName}`,
        });

        replyText = `Appointment Confirmed at ${settings.clinicName}!\nPatient: ${patientRecord.fullName} (${patientRecord.patientCode})\nDate: ${bookedAppointment.date}\nTime: ${bookedAppointment.timeSlot}\nToken: ${bookedAppointment.tokenDisplay}\nDoctor: ${doctor.name}\n\nPlease arrive 10 minutes before your slot.`;
      }
    }
  } else if (parsed.intent === 'RESCHEDULE_APPOINTMENT' && activePatientAppointments.length > 0 && parsed.requestedDate && parsed.requestedTimeSlot) {
    const target = activePatientAppointments[0];
    const slotsForDate = await generateAvailableSlotsForDate(store, parsed.requestedDate, doctor.id);
    if (!slotsForDate.includes(parsed.requestedTimeSlot)) {
      replyText = `Slot ${parsed.requestedTimeSlot} on ${parsed.requestedDate} is unavailable. Available slots: ${
        slotsForDate.slice(0, 8).join(', ') || 'None'
      }`;
    } else {
      bookedAppointment = await store.rescheduleAppointmentAtomic(target.id, parsed.requestedDate, parsed.requestedTimeSlot);
      emitAppointmentUpdated(bookedAppointment);
      const recNotif = await store.createNotification({
        targetRole: 'ALL',
        type: 'APPOINTMENT_RESCHEDULED',
        title: 'WhatsApp Appointment Rescheduled',
        message: `${bookedAppointment.patientName} rescheduled to ${bookedAppointment.date} at ${bookedAppointment.timeSlot} (${bookedAppointment.tokenDisplay}).`,
        appointmentId: bookedAppointment.id,
        patientId: bookedAppointment.patientId,
        patientName: bookedAppointment.patientName,
        tokenDisplay: bookedAppointment.tokenDisplay,
        appointmentTime: bookedAppointment.timeSlot,
        bookingSource: 'WHATSAPP',
      });
      emitNotificationCreated(recNotif);
      replyText = `Your appointment has been rescheduled to ${bookedAppointment.date} at ${bookedAppointment.timeSlot} (Token ${bookedAppointment.tokenDisplay}).`;
    }
  } else if (parsed.intent === 'CANCEL_APPOINTMENT' && activePatientAppointments.length > 0) {
    const target = activePatientAppointments[0];
    bookedAppointment = await store.updateAppointmentStatusAtomic(target.id, 'CANCELLED', {
      userId: 'WHATSAPP_BOT',
      userName: 'WhatsApp AI Bot',
      role: 'WHATSAPP_BOT',
    });
    emitAppointmentUpdated(bookedAppointment);
    const notif = await store.createNotification({
      targetRole: 'ALL',
      type: 'APPOINTMENT_CANCELLED',
      title: 'WhatsApp Appointment Cancelled',
      message: `${bookedAppointment.patientName} (${bookedAppointment.tokenDisplay}) cancelled their appointment via WhatsApp.`,
      appointmentId: bookedAppointment.id,
      patientId: bookedAppointment.patientId,
      patientName: bookedAppointment.patientName,
      tokenDisplay: bookedAppointment.tokenDisplay,
      bookingSource: 'WHATSAPP',
    });
    emitNotificationCreated(notif);
    replyText = `Your appointment (${bookedAppointment.appointmentCode}) for ${bookedAppointment.date} at ${bookedAppointment.timeSlot} has been cancelled. Reply anytime to book a new slot.`;
  }

  const outbound = await sendWhatsAppCloudMessage(params.fromPhone, replyText, {
    patientId: patientRecord?.id,
    appointmentId: bookedAppointment?.id,
    aiIntent: parsed.intent,
  });

  return {
    inbound,
    outbound,
    appointment: bookedAppointment,
    intent: parsed.intent,
  };
}
