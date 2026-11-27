import { Router } from 'express';
import { z } from 'zod';
import { getClinicStore } from '../db/index.js';
import { authenticateRequest, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';

const router = Router();
router.use(authenticateRequest);

const updatePaymentSchema = z.object({
  status: z.enum(['PAID', 'PENDING', 'REFUNDED']),
  method: z.enum(['CASH', 'UPI', 'CARD', 'NET_BANKING']).optional(),
});

// Doctor-only financial analytics calculated strictly from real transactions
router.get('/financial', requireRole('DOCTOR'), async (req, res, next) => {
  try {
    const store = getClinicStore();
    const fromDate = typeof req.query.fromDate === 'string' && req.query.fromDate ? req.query.fromDate : undefined;
    const toDate = typeof req.query.toDate === 'string' && req.query.toDate ? req.query.toDate : undefined;

    const [allPayments, filteredPayments, sales, settings] = await Promise.all([
      store.listPayments(),
      store.listPayments({ fromDate, toDate }),
      store.listPharmacySales(fromDate, toDate),
      store.getSettings(),
    ]);

    const todayStr = new Date().toISOString().slice(0, 10);
    const monthPrefix = todayStr.slice(0, 7);
    const yearPrefix = todayStr.slice(0, 4);

    let totalRevenue = 0;
    let consultationRevenue = 0;
    let pharmacyRevenue = 0;
    let pendingAmount = 0;

    for (const p of filteredPayments) {
      if (p.status === 'PAID') {
        totalRevenue += p.amount;
        if (p.category === 'CONSULTATION') consultationRevenue += p.amount;
        if (p.category === 'PHARMACY') pharmacyRevenue += p.amount;
      } else if (p.status === 'PENDING') {
        pendingAmount += p.amount;
      }
    }

    let dailyRevenue = 0;
    let monthlyRevenue = 0;
    let yearlyRevenue = 0;
    for (const p of allPayments) {
      if (p.status !== 'PAID') continue;
      if (p.date === todayStr) dailyRevenue += p.amount;
      if (p.date.startsWith(monthPrefix)) monthlyRevenue += p.amount;
      if (p.date.startsWith(yearPrefix)) yearlyRevenue += p.amount;
    }

    const dailyMap = new Map<string, { date: string; consultation: number; pharmacy: number; total: number }>();
    for (const p of filteredPayments) {
      if (p.status !== 'PAID') continue;
      const entry = dailyMap.get(p.date) || { date: p.date, consultation: 0, pharmacy: 0, total: 0 };
      if (p.category === 'CONSULTATION') entry.consultation += p.amount;
      if (p.category === 'PHARMACY') entry.pharmacy += p.amount;
      entry.total += p.amount;
      dailyMap.set(p.date, entry);
    }

    const revenueSeries = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));

    res.json({
      clinicName: settings.clinicName,
      summary: {
        totalRevenue,
        consultationRevenue,
        pharmacyRevenue,
        dailyRevenue,
        monthlyRevenue,
        yearlyRevenue,
        pendingAmount,
        transactionCount: filteredPayments.length,
        pharmacySalesCount: sales.length,
      },
      revenueSeries,
      payments: filteredPayments,
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/payments/:id', requireRole('DOCTOR'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = updatePaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payment update' });
      return;
    }
    const store = getClinicStore();
    const updated = await store.updatePaymentStatus(String(req.params.id), parsed.data.status, parsed.data.method);
    if (!updated) {
      res.status(404).json({ error: 'Payment not found' });
      return;
    }
    await store.createAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.name,
      userRole: 'DOCTOR',
      action: 'PAYMENT_STATUS_UPDATED',
      entityType: 'PAYMENT',
      entityId: updated.id,
      details: `Updated receipt ${updated.receiptNumber} to ${updated.status}`,
      ipAddress: req.ip,
    });
    res.json({ payment: updated });
  } catch (err) {
    next(err);
  }
});

// WhatsApp & Booking Source Analytics (safe non-medical booking stats accessible to Doctor & Receptionist)
router.get('/whatsapp', requireRole('DOCTOR', 'RECEPTIONIST'), async (_req, res, next) => {
  try {
    const store = getClinicStore();
    const allAppointments = await store.listAppointments();

    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const weekAgoStr = new Date(now.getTime() - 7 * 86400000).toISOString().slice(0, 10);
    const monthPrefix = todayStr.slice(0, 7);

    const waAll = allAppointments.filter((a) => a.bookingSource === 'WHATSAPP');
    const totalWhatsapp = waAll.length;
    const todayWhatsapp = waAll.filter((a) => a.date === todayStr).length;
    const weekWhatsapp = waAll.filter((a) => a.date >= weekAgoStr && a.date <= todayStr).length;
    const monthWhatsapp = waAll.filter((a) => a.date.startsWith(monthPrefix)).length;
    const confirmedWhatsapp = waAll.filter((a) => a.status !== 'CANCELLED').length;
    const cancelledWhatsapp = waAll.filter((a) => a.status === 'CANCELLED').length;

    const totalWalkIn = allAppointments.filter((a) => a.bookingSource === 'WALK_IN').length;
    const totalReceptionist = allAppointments.filter((a) => a.bookingSource === 'RECEPTIONIST').length;

    // 7-day source comparison chart
    const comparisonSeries: Array<{ date: string; whatsapp: number; walkIn: number; receptionist: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400000).toISOString().slice(0, 10);
      const dayApts = allAppointments.filter((a) => a.date === d && a.status !== 'CANCELLED');
      comparisonSeries.push({
        date: d,
        whatsapp: dayApts.filter((a) => a.bookingSource === 'WHATSAPP').length,
        walkIn: dayApts.filter((a) => a.bookingSource === 'WALK_IN').length,
        receptionist: dayApts.filter((a) => a.bookingSource === 'RECEPTIONIST').length,
      });
    }

    res.json({
      summary: {
        totalWhatsapp,
        todayWhatsapp,
        weekWhatsapp,
        monthWhatsapp,
        confirmedWhatsapp,
        cancelledWhatsapp,
        totalWalkIn,
        totalReceptionist,
      },
      comparisonSeries,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
