import { Router } from 'express';
import { z } from 'zod';
import { getClinicStore } from '../db/index.js';
import { authenticateRequest, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { emitNotificationCreated } from '../realtime/socket.js';

const router = Router();
router.use(authenticateRequest);
router.use(requireRole('DOCTOR')); // Strictly Doctor-only!

const createMedicineSchema = z.object({
  name: z.string().min(2).max(150),
  genericName: z.string().max(150).optional(),
  manufacturer: z.string().min(1).max(120),
  batchNumber: z.string().min(1).max(80),
  purchasePrice: z.coerce.number().min(0),
  sellingPrice: z.coerce.number().min(0),
  availableStock: z.coerce.number().int().min(0),
  minimumStock: z.coerce.number().int().min(0),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  supplierName: z.string().min(1).max(120),
  supplierContact: z.string().max(60).optional(),
  unit: z.string().min(1).max(40).default('Tablets'),
});

const adjustStockSchema = z.object({
  type: z.enum(['STOCK_IN', 'STOCK_OUT', 'PURCHASE', 'ADJUSTMENT', 'EXPIRED']),
  quantity: z.coerce.number().int().min(1),
  unitCost: z.coerce.number().min(0).optional(),
  notes: z.string().max(300).optional(),
});

const saleSchema = z.object({
  medicineId: z.string().min(1),
  patientId: z.string().optional(),
  quantity: z.coerce.number().int().min(1),
  paymentMethod: z.enum(['CASH', 'UPI', 'CARD', 'NET_BANKING']).default('CASH'),
});

router.get('/medicines', async (req, res, next) => {
  try {
    const store = getClinicStore();
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const [medicines, settings] = await Promise.all([store.listMedicines(search), store.getSettings()]);

    const today = new Date().toISOString().slice(0, 10);
    const warningCutoff = new Date(Date.now() + settings.expiryWarningDays * 86400000).toISOString().slice(0, 10);

    const lowStockAlerts = medicines.filter((m) => m.availableStock <= m.minimumStock);
    const expiredMedicines = medicines.filter((m) => m.expiryDate < today && m.availableStock > 0);
    const expiringSoon = medicines.filter((m) => m.expiryDate >= today && m.expiryDate <= warningCutoff && m.availableStock > 0);

    res.json({
      medicines,
      alerts: {
        lowStockCount: lowStockAlerts.length,
        expiredCount: expiredMedicines.length,
        expiringSoonCount: expiringSoon.length,
        lowStockAlerts,
        expiredMedicines,
        expiringSoon,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/medicines', async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = createMedicineSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid medicine data' });
      return;
    }
    const store = getClinicStore();
    const medicine = await store.createMedicine(parsed.data);

    if (medicine.availableStock > 0) {
      // Log initial stock transaction cleanly via update/log
      await store.createAuditLog({
        userId: req.authUser!.id,
        userName: req.authUser!.name,
        userRole: 'DOCTOR',
        action: 'MEDICINE_ADDED',
        entityType: 'MEDICINE',
        entityId: medicine.id,
        details: `Added ${medicine.name} (${medicine.medicineCode}) with stock ${medicine.availableStock}`,
        ipAddress: req.ip,
      });
    }

    res.status(201).json({ medicine });
  } catch (err) {
    next(err);
  }
});

router.patch('/medicines/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = createMedicineSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid medicine update' });
      return;
    }
    const store = getClinicStore();
    const updated = await store.updateMedicine(String(req.params.id), parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Medicine not found' });
      return;
    }
    await store.createAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.name,
      userRole: 'DOCTOR',
      action: 'MEDICINE_UPDATED',
      entityType: 'MEDICINE',
      entityId: updated.id,
      details: `Updated ${updated.name} (${updated.medicineCode})`,
      ipAddress: req.ip,
    });
    res.json({ medicine: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/medicines/:id/stock', async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = adjustStockSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid stock adjustment' });
      return;
    }
    const store = getClinicStore();
    const result = await store.adjustStockAtomic({
      medicineId: String(req.params.id),
      type: parsed.data.type,
      quantity: parsed.data.quantity,
      unitCost: parsed.data.unitCost,
      notes: parsed.data.notes,
      performedByUserId: req.authUser!.id,
      performedByName: req.authUser!.name,
    });

    if (result.medicine.availableStock <= result.medicine.minimumStock) {
      const notif = await store.createNotification({
        targetRole: 'DOCTOR',
        type: 'LOW_STOCK',
        title: 'Low Medicine Stock Alert',
        message: `${result.medicine.name} (${result.medicine.batchNumber}) has only ${result.medicine.availableStock} ${result.medicine.unit} left.`,
      });
      emitNotificationCreated(notif);
    }

    res.json(result);
  } catch (err: any) {
    if (err?.message?.includes('Insufficient stock')) {
      res.status(409).json({ error: err.message });
      return;
    }
    next(err);
  }
});

router.get('/transactions', async (req, res, next) => {
  try {
    const store = getClinicStore();
    const medicineId = typeof req.query.medicineId === 'string' && req.query.medicineId ? req.query.medicineId : undefined;
    const transactions = await store.listInventoryTransactions(medicineId);
    res.json({ transactions });
  } catch (err) {
    next(err);
  }
});

router.get('/sales', async (req, res, next) => {
  try {
    const store = getClinicStore();
    const fromDate = typeof req.query.fromDate === 'string' ? req.query.fromDate : undefined;
    const toDate = typeof req.query.toDate === 'string' ? req.query.toDate : undefined;
    const sales = await store.listPharmacySales(fromDate, toDate);
    const totalAmount = sales.reduce((sum, s) => sum + s.totalAmount, 0);
    const totalUnits = sales.reduce((sum, s) => sum + s.quantity, 0);
    res.json({ sales, summary: { totalAmount, totalUnits, count: sales.length } });
  } catch (err) {
    next(err);
  }
});

router.post('/sales', async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = saleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid sale details' });
      return;
    }
    const store = getClinicStore();
    const result = await store.recordPharmacySaleAtomic({
      ...parsed.data,
      soldByUserId: req.authUser!.id,
      soldByName: req.authUser!.name,
    });

    if (result.medicine.availableStock <= result.medicine.minimumStock) {
      const notif = await store.createNotification({
        targetRole: 'DOCTOR',
        type: 'LOW_STOCK',
        title: 'Low Medicine Stock Alert',
        message: `${result.medicine.name} dropped to ${result.medicine.availableStock} ${result.medicine.unit} after sale.`,
      });
      emitNotificationCreated(notif);
    }

    await store.createAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.name,
      userRole: 'DOCTOR',
      action: 'PHARMACY_SALE_RECORDED',
      entityType: 'PHARMACY_SALE',
      entityId: result.sale.id,
      details: `Sold ${result.sale.quantity}x ${result.sale.medicineName} (${result.sale.transactionId}) for ${result.sale.totalAmount}`,
      ipAddress: req.ip,
    });

    res.status(201).json(result);
  } catch (err: any) {
    if (err?.message?.includes('Insufficient stock')) {
      res.status(409).json({ error: err.message });
      return;
    }
    next(err);
  }
});

export default router;
