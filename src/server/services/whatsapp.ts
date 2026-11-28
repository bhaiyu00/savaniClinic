import axios from 'axios';
import type { AppointmentRecord, Gender, WhatsAppMessageRecord } from '../../shared/types';
import { generateAvailableSlotsForDate, getClinicStore } from '../db/index';
import {
  emitAppointmentUpdated,
  emitNewAppointment,
  emitNotificationCreated,
  emitPatientRegistered,
  emitWhatsAppMessageReceived,
} from '../realtime/socket';
import { cleanEnvSecret, generateId } from '../utils/crypto';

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

type BotIntent =
  | 'GREETING'
  | 'CHECK_AVAILABILITY'
  | 'BOOK_APPOINTMENT'
  | 'RESCHEDULE_APPOINTMENT'
  | 'CANCEL_APPOINTMENT'
  | 'GENERAL_QUERY';

interface BotDecision {
  intent: BotIntent;
  patientName?: string;
  age?: number;
  gender?: Gender;
  requestedDate?: string;
  requestedTimeSlot?: string;
  appointmentType?: 'NEW_CONSULTATION' | 'FOLLOW_UP' | 'CHECKUP';
  replyMessage: string;
}

interface UpcomingDate {
  dateStr: string;
  dayLabel: string;
}

function isHindiOrHinglish(text: string): boolean {
  return /\b(?:hai|hain|karna|karni|krna|krni|chahiye|mujhe|mera|meri|aaj|kal|naam|umar)\b|[\u0900-\u097f]/i.test(text);
}

function parseDateFromText(text: string, upcomingDates: UpcomingDate[]): string | undefined {
  const normalized = text.toLowerCase();
  if (/\b(?:today|aaj)\b|आज/.test(normalized)) return upcomingDates[0]?.dateStr;
  if (/\b(?:tomorrow|kal)\b|कल/.test(normalized)) return upcomingDates[1]?.dateStr;

  const isoDate = text.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (isoDate) {
    const date = `${isoDate[1]}-${isoDate[2].padStart(2, '0')}-${isoDate[3].padStart(2, '0')}`;
    if (upcomingDates.some((upcoming) => upcoming.dateStr === date)) return date;
  }

  const dayFirstDate = text.match(/\b(\d{1,2})[./-](\d{1,2})[./-](20\d{2})\b/);
  if (dayFirstDate) {
    const date = `${dayFirstDate[3]}-${dayFirstDate[2].padStart(2, '0')}-${dayFirstDate[1].padStart(2, '0')}`;
    if (upcomingDates.some((upcoming) => upcoming.dateStr === date)) return date;
  }

  const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  return upcomingDates.find((upcoming) => {
    const weekday = weekdays[new Date(`${upcoming.dateStr}T00:00:00Z`).getUTCDay()];
    return new RegExp(`\\b${weekday}\\b`, 'i').test(normalized);
  })?.dateStr;
}

function parseTimeFromText(text: string): string | undefined {
  const match = text.match(/\b(\d{1,2}):(\d{2})\s*(am|pm)?\b|\b(\d{1,2})\s*(am|pm)\b/i);
  if (!match) return undefined;

  let hour = Number(match[1] ?? match[4]);
  const minute = Number(match[2] ?? 0);
  const meridiem = (match[3] ?? match[5])?.toLowerCase();
  if (minute > 59 || hour > (meridiem ? 12 : 23) || hour < 0) return undefined;
  if (meridiem) {
    if (hour === 12) hour = 0;
    if (meridiem === 'pm') hour += 12;
  }
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function extractBookingDetails(
  messages: string[],
  upcomingDates: UpcomingDate[],
): Omit<BotDecision, 'intent' | 'replyMessage'> {
  const details: Omit<BotDecision, 'intent' | 'replyMessage'> = {};

  for (const message of messages) {
    const nameMatch = message.match(
      /(?:full\s*name|my\s+name\s+is|name|mera\s+naam|मेरा\s+नाम)\s*(?:is|hai)?\s*[:=-]?\s*([^,;|\n]+?)(?=\s*(?:[,;|]\s*)?(?:age|gender|date|time|slot)\s*[:=-]?|[,;|\n]|$)/iu,
    );
    if (nameMatch) {
      const name = nameMatch[1].trim().replace(/\s+(?:hai|is)$/i, '').trim();
      if (name.length >= 2 && !/\d/.test(name)) details.patientName = name;
    }

    const labeledAge = message.match(/(?:\bage\b|\baged\b|\bumar\b|उम्र)\s*(?:(?:is|hai)\s*)?[:=-]?\s*(\d{1,3})\b/i);
    const yearsAge = message.match(/\b(\d{1,3})\s*(?:years?|yrs?|saal)\b/i);
    const age = Number(labeledAge?.[1] ?? yearsAge?.[1]);
    if (Number.isInteger(age) && age >= 0 && age <= 130) details.age = age;

    if (/\b(?:female|woman|girl|mahila|ladki)\b|महिला|लड़की/i.test(message)) {
      details.gender = 'FEMALE';
    } else if (/\b(?:male|man|boy|purush|ladka)\b|पुरुष|लड़का/i.test(message)) {
      details.gender = 'MALE';
    } else if (/\b(?:other|non[\s-]?binary)\b/i.test(message)) {
      details.gender = 'OTHER';
    }

    const date = parseDateFromText(message, upcomingDates);
    if (date) details.requestedDate = date;
    const time = parseTimeFromText(message);
    if (time) details.requestedTimeSlot = time;
  }

  return details;
}

function formatAvailableDates(upcomingDates: UpcomingDate[], slotLists: string[][], limit = 4): string {
  return upcomingDates
    .map((date, index) => {
      const slots = slotLists[index];
      return slots.length > 0
        ? `- ${date.dayLabel} (${date.dateStr}): ${slots.slice(0, limit).join(', ')}`
        : '';
    })
    .filter(Boolean)
    .join('\n');
}

export async function processInboundWhatsAppMessage(params: {
  wamid: string;
  fromPhone: string;
  messageText: string;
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

  const message = params.messageText.trim();
  const normalizedMessage = message.toLowerCase();
  const isHindi = isHindiOrHinglish(message);
  const isGreeting = /^(hi+|hello+|hey+|namaste|namaskar|good morning|good afternoon|good evening)[!.?,\s]*$/i.test(message);
  const isCancellation = /\b(?:cancel|cancellation|cancel kar|cancel karna)\b|रद्द/i.test(message);
  const isReschedule = /\b(?:reschedule|postpone|change|shift|move)\b|समय बदल|तारीख बदल/i.test(message);
  const isBookingRequest =
    /\b(?:book(?:ing)?|reserve|schedule|fix)\b.{0,50}\b(?:appointment|slot)\b|\b(?:appointment|slot)\b.{0,50}\b(?:book|booking|reserve|schedule|fix|karni|karna|krni|krna|chahiye|chahie)\b|\bnew\s+appointment\b|\bbook\b/i.test(
      message,
    );
  const isAvailabilityRequest = /\b(?:availability|available slots|free slots|time slots|slot timings)\b|खाली स्लॉट|समय उपलब्ध/i.test(message);
  const latestOutbound = [...recentHistory].reverse().find((record) => record.direction === 'OUTBOUND');
  const pendingIntent: BotIntent | undefined =
    latestOutbound?.aiIntent === 'BOOK_APPOINTMENT' || latestOutbound?.aiIntent === 'RESCHEDULE_APPOINTMENT'
      ? latestOutbound.aiIntent
      : undefined;
  const intent: BotIntent = isCancellation
    ? 'CANCEL_APPOINTMENT'
    : isReschedule
      ? 'RESCHEDULE_APPOINTMENT'
      : isGreeting
        ? 'GREETING'
        : isBookingRequest
          ? 'BOOK_APPOINTMENT'
          : pendingIntent || (isAvailabilityRequest ? 'CHECK_AVAILABILITY' : 'GENERAL_QUERY');

  const isContinuingFlow = pendingIntent === intent && !isBookingRequest && !isReschedule;
  let detailMessages = [message];
  if (isContinuingFlow && pendingIntent) {
    let flowStart = 0;
    recentHistory.forEach((record, index) => {
      if (record.direction === 'OUTBOUND' && record.aiIntent !== pendingIntent) flowStart = index + 1;
    });
    detailMessages = [
      ...recentHistory
        .slice(flowStart)
        .filter((record) => record.direction === 'INBOUND')
        .map((record) => record.messageText),
      message,
    ];
  }

  const parsed: BotDecision = {
    ...extractBookingDetails(detailMessages, upcomingDates),
    intent,
    replyMessage: '',
  };
  const fallbackReply = isHindi
    ? `Namaste! ${settings.clinicName} mein aapka swagat hai. Appointment book, reschedule ya cancel karne ke liye message karein.`
    : `Hello! Welcome to ${settings.clinicName}. I can help book, reschedule, or cancel an appointment.`;
  if (intent === 'GREETING') {
    parsed.replyMessage = isHindi
      ? `Namaste! ${settings.clinicName} mein aapka swagat hai. Appointment ke liye booking, reschedule ya cancellation mein madad chahiye?`
      : `Hello! Welcome to ${settings.clinicName}. Would you like to book, reschedule, or cancel an appointment?`;
  } else if (intent === 'GENERAL_QUERY') {
    if (/\b(?:timing|timings|hours|open|closing)\b/i.test(normalizedMessage)) {
      parsed.replyMessage = `Clinic timings: ${settings.morningStart}-${settings.morningEnd} and ${settings.eveningStart}-${settings.eveningEnd}.`;
    } else if (/\b(?:fee|fees|charge|charges|cost)\b/i.test(normalizedMessage)) {
      parsed.replyMessage = `The consultation fee is INR ${settings.defaultConsultationFee}.`;
    } else {
      parsed.replyMessage = fallbackReply;
    }
  } else if (intent === 'CHECK_AVAILABILITY') {
    const dateIndex = upcomingDates.findIndex((date) => date.dateStr === parsed.requestedDate);
    if (dateIndex >= 0) {
      const slots = slotLists[dateIndex];
      parsed.replyMessage = slots.length
        ? `Available slots on ${upcomingDates[dateIndex].dayLabel} (${upcomingDates[dateIndex].dateStr}): ${slots.slice(0, 12).join(', ')}.`
        : `There are no available slots on ${upcomingDates[dateIndex].dateStr}.`;
    } else {
      const options = formatAvailableDates(upcomingDates, slotLists, 4);
      parsed.replyMessage = options
        ? `Available dates and slots:\n${options}`
        : 'There are no available slots in the next 7 days. Please contact the clinic to arrange an appointment.';
    }
  } else if (intent === 'RESCHEDULE_APPOINTMENT') {
    parsed.replyMessage = activePatientAppointments.length
      ? 'Please share the new appointment date and a time slot from the available options.'
      : 'I could not find an active appointment for this WhatsApp number. Please contact the clinic if you need help.';
  }

  let replyText = parsed.replyMessage || fallbackReply;
  let bookedAppointment: AppointmentRecord | undefined;
  let patientRecord = existingPatient;

  if (parsed.intent === 'BOOK_APPOINTMENT') {
    const resolvedName = existingPatient?.fullName ?? parsed.patientName?.trim();
    const resolvedAge = existingPatient?.age ?? parsed.age;
    const resolvedGender = existingPatient?.gender ?? (
      parsed.gender === 'MALE' || parsed.gender === 'FEMALE' || parsed.gender === 'OTHER'
        ? parsed.gender
        : undefined
    );
    const patientAge =
      typeof resolvedAge === 'number' && Number.isInteger(resolvedAge) && resolvedAge >= 0
        ? resolvedAge
        : undefined;
    const requestedDateIndex = upcomingDates.findIndex((date) => date.dateStr === parsed.requestedDate);
    const requestedDate = requestedDateIndex >= 0 ? upcomingDates[requestedDateIndex].dateStr : undefined;
    const requestedTimeSlot = parsed.requestedTimeSlot;
    const slotsForDate = requestedDateIndex >= 0 ? slotLists[requestedDateIndex] : [];
    const missingDetails: string[] = [];

    if (!existingPatient) {
      if (!resolvedName) missingDetails.push(isHindi ? 'aapka poora naam' : 'your full name');
      if (patientAge === undefined) missingDetails.push(isHindi ? 'aapki age' : 'your age in years');
      if (!resolvedGender) missingDetails.push(isHindi ? 'aapka gender (male/female/other)' : 'your gender (male, female, or other)');
    }

    if (requestedDateIndex < 0) {
      missingDetails.push(isHindi ? 'agle 7 din ke andar appointment ki date' : 'an appointment date within the next 7 days');
      if (!parsed.requestedTimeSlot) missingDetails.push(isHindi ? 'pasand ka time slot' : 'a preferred time slot');
    } else if (slotsForDate.length === 0) {
      missingDetails.push(isHindi ? 'koi doosri appointment date' : 'a different appointment date');
      if (!parsed.requestedTimeSlot) missingDetails.push(isHindi ? 'pasand ka time slot' : 'a preferred time slot');
    } else if (!parsed.requestedTimeSlot) {
      missingDetails.push(isHindi ? 'pasand ka time slot' : 'a preferred time slot');
    } else if (!slotsForDate.includes(parsed.requestedTimeSlot)) {
      missingDetails.push(isHindi ? 'available time slot' : 'an available time slot');
    }

    if (missingDetails.length > 0) {
      if (slotLists.every((slots) => slots.length === 0)) {
        replyText = isHindi
          ? 'Agle 7 din mein koi slot available nahi hai. Appointment ke liye clinic se sampark karein.'
          : 'There are no available slots in the next 7 days. Please contact the clinic to arrange an appointment.';
      } else {
        const availableDateOptions = upcomingDates
          .map((date, index) => {
            const slots = slotLists[index];
            return slots.length > 0
              ? `- ${date.dayLabel} (${date.dateStr}): ${slots.slice(0, 4).join(', ')}`
              : '';
          })
          .filter(Boolean)
          .join('\n');
        const detailExample = existingPatient
          ? 'Date: YYYY-MM-DD | Time: HH:mm'
          : 'Name: Ravi Kumar | Age: 30 | Gender: Female | Date: YYYY-MM-DD | Time: HH:mm';
        const detailRequest = isHindi
          ? `Kripya yeh details bhejein: ${missingDetails.join(', ')}. Example: ${detailExample}.`
          : `Please share ${missingDetails.join(', ')}. Example: ${detailExample}.`;
        let slotGuidance: string;

        if (requestedDate && slotsForDate.length > 0) {
          slotGuidance = parsed.requestedTimeSlot && !slotsForDate.includes(parsed.requestedTimeSlot)
            ? isHindi
              ? `${requestedDate} ko ${parsed.requestedTimeSlot} available nahi hai. Inmein se slot chunein: ${slotsForDate.slice(0, 8).join(', ')}.`
              : `${parsed.requestedTimeSlot} is not available on ${requestedDate}. Choose a slot on that date: ${slotsForDate.slice(0, 8).join(', ')}.`
            : isHindi
              ? `${requestedDate} ke available slots: ${slotsForDate.slice(0, 8).join(', ')}.`
              : `Available slots on ${requestedDate}: ${slotsForDate.slice(0, 8).join(', ')}.`;
        } else {
          slotGuidance = isHindi
            ? `In available dates aur slots mein se chunein:\n${availableDateOptions}`
            : `Choose from these available dates and slots:\n${availableDateOptions}`;
        }

        replyText = isHindi
          ? `Appointment book karne ke liye: ${detailRequest}\n${slotGuidance}`
          : `I can help book your appointment. ${detailRequest}\n${slotGuidance}`;
      }
    } else {
      if (!requestedDate || !requestedTimeSlot) {
        throw new Error('WhatsApp booking details passed validation without a date and time slot');
      }
      if (!patientRecord) {
        if (!resolvedName || patientAge === undefined || !resolvedGender) {
          throw new Error('WhatsApp booking details passed validation without required patient information');
        }
        patientRecord = await store.createPatient({
          fullName: resolvedName,
          mobile: params.fromPhone,
          age: patientAge,
          gender: resolvedGender,
          address: 'Registered via WhatsApp',
          category: 'GENERAL',
        });
        emitPatientRegistered(patientRecord);
      }

      bookedAppointment = await store.createAppointmentAtomic({
        patientId: patientRecord.id,
        doctorId: doctor.id,
        date: requestedDate,
        timeSlot: requestedTimeSlot,
        bookingSource: 'WHATSAPP',
        appointmentType: parsed.appointmentType || 'NEW_CONSULTATION',
        notes: 'Booked via Savani Clinic WhatsApp Assistant',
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
        userName: 'WhatsApp Bot',
        userRole: 'WHATSAPP_BOT',
        action: 'WHATSAPP_APPOINTMENT_CREATED',
        entityType: 'APPOINTMENT',
        entityId: bookedAppointment.id,
        details: `Booked ${bookedAppointment.appointmentCode} (${bookedAppointment.tokenDisplay}) for ${patientRecord.fullName}`,
      });

      replyText = isHindi
        ? `${settings.clinicName} mein appointment confirm ho gayi!\nPatient: ${patientRecord.fullName} (${patientRecord.patientCode})\nDate: ${bookedAppointment.date}\nTime: ${bookedAppointment.timeSlot}\nToken: ${bookedAppointment.tokenDisplay}\nDoctor: ${doctor.name}\n\nKripya apne slot se 10 minute pehle pahunchein.`
        : `Appointment Confirmed at ${settings.clinicName}!\nPatient: ${patientRecord.fullName} (${patientRecord.patientCode})\nDate: ${bookedAppointment.date}\nTime: ${bookedAppointment.timeSlot}\nToken: ${bookedAppointment.tokenDisplay}\nDoctor: ${doctor.name}\n\nPlease arrive 10 minutes before your slot.`;
    }
  } else if (parsed.intent === 'RESCHEDULE_APPOINTMENT') {
    if (activePatientAppointments.length === 0) {
      replyText = isHindi
        ? 'Is WhatsApp number par koi active appointment nahi mili. Madad ke liye clinic se sampark karein.'
        : 'I could not find an active appointment for this WhatsApp number. Please contact the clinic if you need help.';
    } else {
      const dateIndex = upcomingDates.findIndex((date) => date.dateStr === parsed.requestedDate);
      const slotsForDate = dateIndex >= 0 ? slotLists[dateIndex] : [];
      if (dateIndex < 0 || slotsForDate.length === 0) {
        const availableDates = formatAvailableDates(upcomingDates, slotLists);
        replyText = isHindi
          ? `Nayi date aur time slot chunein. Available options:\n${availableDates || 'Agle 7 din mein koi slot available nahi hai.'}`
          : `Please choose a new date and time slot. Available options:\n${availableDates || 'There are no available slots in the next 7 days.'}`;
      } else if (!parsed.requestedTimeSlot || !slotsForDate.includes(parsed.requestedTimeSlot)) {
        replyText = isHindi
          ? `${parsed.requestedDate} ke available slots: ${slotsForDate.slice(0, 8).join(', ')}.`
          : `Available slots on ${parsed.requestedDate}: ${slotsForDate.slice(0, 8).join(', ')}.`;
      } else {
        const target = activePatientAppointments[0];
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
        replyText = isHindi
          ? `Aapki appointment ${bookedAppointment.date} ko ${bookedAppointment.timeSlot} par reschedule ho gayi. Token: ${bookedAppointment.tokenDisplay}.`
          : `Your appointment has been rescheduled to ${bookedAppointment.date} at ${bookedAppointment.timeSlot} (Token ${bookedAppointment.tokenDisplay}).`;
      }
    }
  } else if (parsed.intent === 'CANCEL_APPOINTMENT' && activePatientAppointments.length > 0) {
    const target = activePatientAppointments[0];
    bookedAppointment = await store.updateAppointmentStatusAtomic(target.id, 'CANCELLED', {
      userId: 'WHATSAPP_BOT',
      userName: 'WhatsApp Bot',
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
    replyText = isHindi
      ? `Aapki appointment (${bookedAppointment.appointmentCode}) ${bookedAppointment.date} ko ${bookedAppointment.timeSlot} par cancel ho gayi.`
      : `Your appointment (${bookedAppointment.appointmentCode}) for ${bookedAppointment.date} at ${bookedAppointment.timeSlot} has been cancelled. Reply anytime to book a new slot.`;
  } else if (parsed.intent === 'CANCEL_APPOINTMENT') {
    replyText = isHindi
      ? 'Is WhatsApp number par koi active appointment nahi mili.'
      : 'I could not find an active appointment for this WhatsApp number.';
  }

  const outboundIntent =
    bookedAppointment && parsed.intent === 'BOOK_APPOINTMENT'
      ? 'BOOK_APPOINTMENT_CONFIRMED'
      : bookedAppointment && parsed.intent === 'RESCHEDULE_APPOINTMENT'
        ? 'RESCHEDULE_APPOINTMENT_CONFIRMED'
        : parsed.intent;
  const outbound = await sendWhatsAppCloudMessage(params.fromPhone, replyText, {
    patientId: patientRecord?.id,
    appointmentId: bookedAppointment?.id,
    aiIntent: outboundIntent,
  });

  return {
    inbound,
    outbound,
    appointment: bookedAppointment,
    intent: parsed.intent,
  };
}
