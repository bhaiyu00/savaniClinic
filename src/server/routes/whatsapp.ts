import { Router } from 'express';
import { getClinicStore } from '../db/index.js';
import { authenticateRequest, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { emitWhatsAppMessageReceived } from '../realtime/socket.js';
import { isWhatsAppConfigured, processInboundWhatsAppMessage, sendWhatsAppCloudMessage } from '../services/whatsapp.js';
import { cleanEnvSecret, verifyWhatsAppSignature } from '../utils/crypto.js';

const router = Router();

// Public Meta WhatsApp Cloud API Webhook Verification
router.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  const expectedToken = cleanEnvSecret(process.env.WHATSAPP_VERIFY_TOKEN);

  if (mode === 'subscribe' && expectedToken && token === expectedToken && typeof challenge === 'string') {
    res.status(200).type('text/plain').send(challenge);
    return;
  }
  res.sendStatus(403);
});

// Public Meta WhatsApp Cloud API Webhook Receiver (expects rawBody on req)
router.post('/webhook', (req: any, res) => {
  try {
    const appSecret = cleanEnvSecret(process.env.WHATSAPP_APP_SECRET);
    if (!appSecret) {
      res.status(503).json({ error: 'WhatsApp webhook app secret is not configured' });
      return;
    }

    const signature = req.headers['x-hub-signature-256'] as string | undefined;
    if (!req.rawBody || !verifyWhatsAppSignature(req.rawBody, signature, appSecret)) {
      console.warn('[WhatsApp Webhook] Rejected request due to missing or invalid x-hub-signature-256');
      res.status(401).json({ error: 'Invalid webhook signature' });
      return;
    }

    const body = req.body;
    if (body?.object !== 'whatsapp_business_account') {
      res.sendStatus(200);
      return;
    }

    // Respond 200 OK immediately so Meta Cloud API never hits the 5-second webhook timeout
    res.sendStatus(200);

    const entries = Array.isArray(body.entry) ? body.entry : [];
    setImmediate(() => {
      void (async () => {
        const store = getClinicStore();
        for (const entry of entries) {
          const changes = Array.isArray(entry.changes) ? entry.changes : [];
          for (const change of changes) {
            const value = change?.value;
            if (!value) continue;

            // Delivery status tracking (sent / delivered / read / failed)
            if (Array.isArray(value.statuses)) {
              for (const st of value.statuses) {
                if (st?.id && st?.status) {
                  const status = String(st.status).toUpperCase();
                  let mappedStatus: 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';
                  switch (status) {
                    case 'SENT':
                    case 'DELIVERED':
                    case 'READ':
                    case 'FAILED':
                      mappedStatus = status;
                      break;
                    default:
                      console.warn(`[WhatsApp Webhook] Ignoring unknown delivery status: ${status}`);
                      continue;
                  }
                  const errMsg = st.errors?.[0]?.title || st.errors?.[0]?.message;
                  try {
                    await store.updateWhatsAppDeliveryStatus(String(st.id), mappedStatus, errMsg);
                  } catch (err) {
                    console.error('[WhatsApp Webhook] Failed to update delivery status:', err);
                  }
                  emitWhatsAppMessageReceived({ wamid: String(st.id), deliveryStatus: mappedStatus });
                }
              }
            }

            // Inbound patient messages
            if (Array.isArray(value.messages)) {
              const contacts = Array.isArray(value.contacts) ? value.contacts : [];
              for (const msg of value.messages) {
                const wamid = String(msg.id || '');
                const fromPhone = String(msg.from || '');
                const profileName = contacts.find((c: any) => c.wa_id === fromPhone)?.profile?.name;
                const textBody =
                  msg.type === 'text'
                    ? msg.text?.body
                    : msg.type === 'button'
                    ? msg.button?.text
                    : msg.type === 'interactive'
                    ? msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title
                    : undefined;

                if (wamid && fromPhone && textBody) {
                  await processInboundWhatsAppMessage({
                    wamid,
                    fromPhone: `+${fromPhone.replace(/^\+/, '')}`,
                    messageText: String(textBody),
                    profileName,
                  }).catch((err) => {
                    console.error('[WhatsApp Webhook Processing Error]', err?.message || err);
                  });
                }
              }
            }
          }
        }
      })().catch((err) => {
        console.error('[WhatsApp Webhook Processing Error]', err);
      });
    });
  } catch (err) {
    console.error('[WhatsApp Webhook Error]', err);
    if (!res.headersSent) {
      res.sendStatus(500);
    }
  }
});

// Protected routes below
router.use(authenticateRequest);

router.get('/status', requireRole('DOCTOR'), (_req, res) => {
  res.json({
    configured: isWhatsAppConfigured(),
    hasAccessToken: Boolean(cleanEnvSecret(process.env.WHATSAPP_ACCESS_TOKEN)),
    hasPhoneNumberId: Boolean(cleanEnvSecret(process.env.WHATSAPP_PHONE_NUMBER_ID)),
    hasVerifyToken: Boolean(cleanEnvSecret(process.env.WHATSAPP_VERIFY_TOKEN)),
    hasAppSecret: Boolean(cleanEnvSecret(process.env.WHATSAPP_APP_SECRET)),
    hasGeminiKey: Boolean(cleanEnvSecret(process.env.GEMINI_API_KEY)),
    appUrl: cleanEnvSecret(process.env.APP_URL) || null,
  });
});

router.get('/messages', requireRole('DOCTOR'), async (req, res, next) => {
  try {
    const store = getClinicStore();
    const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 100));
    const messages = await store.listWhatsAppMessages(limit);
    res.json({ messages });
  } catch (err) {
    next(err);
  }
});

router.post('/send-reminder/:appointmentId', requireRole('DOCTOR', 'RECEPTIONIST'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const store = getClinicStore();
    const apt = await store.findAppointmentById(String(req.params.appointmentId));
    if (!apt) {
      res.status(404).json({ error: 'Appointment not found' });
      return;
    }
    const settings = await store.getSettings();
    const text = `Reminder from ${settings.clinicName}: Dear ${apt.patientName}, your appointment (${apt.tokenDisplay}) with ${apt.doctorName} is scheduled for ${apt.date} at ${apt.timeSlot}.`;
    const record = await sendWhatsAppCloudMessage(apt.patientMobile, text, {
      patientId: apt.patientId,
      appointmentId: apt.id,
      aiIntent: 'REMINDER',
    });
    await store.createAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.name,
      userRole: req.authUser!.role,
      action: 'WHATSAPP_REMINDER_SENT',
      entityType: 'APPOINTMENT',
      entityId: apt.id,
      details: `Triggered WhatsApp reminder to ${apt.patientMobile} (${record.deliveryStatus})`,
      ipAddress: req.ip,
    });
    res.json({ message: record });
  } catch (err) {
    next(err);
  }
});

export default router;
