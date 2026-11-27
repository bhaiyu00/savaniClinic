import { Router } from 'express';
import { getClinicStore } from '../db/index.js';
import { authenticateRequest, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(authenticateRequest);
router.use(requireRole('DOCTOR')); // Strictly Doctor-only!

router.get('/', async (req, res, next) => {
  try {
    const store = getClinicStore();
    const [prescriptions, clinicSettings] = await Promise.all([
      store.listPrescriptions({
        patientId: typeof req.query.patientId === 'string' && req.query.patientId ? req.query.patientId : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
      }),
      store.getSettings(),
    ]);
    res.json({ prescriptions, clinicSettings });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const store = getClinicStore();
    const prescription = await store.findPrescriptionById(String(req.params.id));
    if (!prescription) {
      res.status(404).json({ error: 'Prescription not found' });
      return;
    }
    const settings = await store.getSettings();
    res.json({ prescription, clinicSettings: settings });
  } catch (err) {
    next(err);
  }
});

export default router;
