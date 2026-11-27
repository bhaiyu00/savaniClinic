import { Router } from 'express';
import { getClinicStore } from '../db/index.js';
import { authenticateRequest, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { emitNotificationAcknowledged } from '../realtime/socket.js';

const router = Router();
router.use(authenticateRequest);

router.get('/', requireRole('DOCTOR', 'RECEPTIONIST'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const store = getClinicStore();
    const role = req.authUser!.role;
    const [notifications, pendingArrivals] = await Promise.all([
      store.listNotifications(role),
      role === 'DOCTOR' ? store.listUnacknowledgedArrivals() : Promise.resolve([]),
    ]);
    res.json({ notifications, pendingArrivals });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/acknowledge', requireRole('DOCTOR'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const store = getClinicStore();
    const updated = await store.acknowledgeNotification(String(req.params.id));
    if (!updated) {
      res.status(404).json({ error: 'Notification not found' });
      return;
    }
    emitNotificationAcknowledged(updated);
    res.json({ notification: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/mark-read', requireRole('DOCTOR', 'RECEPTIONIST'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const store = getClinicStore();
    await store.markAllNotificationsRead(req.authUser!.role);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
