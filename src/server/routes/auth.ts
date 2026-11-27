import { Router } from 'express';
import { z } from 'zod';
import { getClinicStore } from '../db/index.js';
import {
  authenticateRequest,
  clearAuthCookie,
  setAuthCookie,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import { hashPassword, signSessionToken, verifyPassword } from '../utils/crypto.js';

const router = Router();

const bootstrapSchema = z.object({
  doctorName: z.string().min(2).max(100),
  doctorEmail: z.string().email(),
  doctorPassword: z.string().min(8).max(128),
  qualification: z.string().max(120).optional(),
  registrationNumber: z.string().max(60).optional(),
  receptionistName: z.string().min(2).max(100).optional(),
  receptionistEmail: z.string().email().optional(),
  receptionistPassword: z.string().min(8).max(128).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.get('/bootstrap-status', async (_req, res, next) => {
  try {
    const store = getClinicStore();
    const count = await store.countUsers();
    res.json({ initialized: count > 0 });
  } catch (err) {
    next(err);
  }
});

router.post('/bootstrap', async (req, res, next) => {
  try {
    const store = getClinicStore();
    const count = await store.countUsers();
    if (count > 0) {
      res.status(403).json({ error: 'Clinic accounts are already initialized. Please sign in.' });
      return;
    }

    const parsed = bootstrapSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid setup data' });
      return;
    }

    const data = parsed.data;
    if (
      (data.receptionistEmail && !data.receptionistPassword) ||
      (!data.receptionistEmail && data.receptionistPassword)
    ) {
      res.status(400).json({ error: 'Both receptionist email and password are required when adding a receptionist' });
      return;
    }

    const doctor = await store.createUser({
      name: data.doctorName,
      email: data.doctorEmail,
      passwordHash: hashPassword(data.doctorPassword),
      role: 'DOCTOR',
      qualification: data.qualification || 'MBBS, MD (General Medicine)',
      registrationNumber: data.registrationNumber || 'G-24819',
      specialization: 'General Medicine',
    });

    await store.updateSettings({
      doctorDisplayName: doctor.name,
      doctorQualification: doctor.qualification || 'MBBS, MD (General Medicine)',
      doctorRegistrationNumber: doctor.registrationNumber || 'G-24819',
    });

    let receptionist = null;
    if (data.receptionistEmail && data.receptionistPassword) {
      if (data.receptionistEmail.toLowerCase() === data.doctorEmail.toLowerCase()) {
        res.status(400).json({ error: 'Receptionist email must differ from Doctor email' });
        return;
      }
      receptionist = await store.createUser({
        name: data.receptionistName || 'Front Desk Receptionist',
        email: data.receptionistEmail,
        passwordHash: hashPassword(data.receptionistPassword),
        role: 'RECEPTIONIST',
      });
    }

    await store.createAuditLog({
      userId: doctor.id,
      userName: doctor.name,
      userRole: 'DOCTOR',
      action: 'INITIAL_CLINIC_SETUP',
      entityType: 'USER',
      entityId: doctor.id,
      details: `Initialized Savani Clinic Doctor account${receptionist ? ' and Receptionist account' : ''}`,
      ipAddress: req.ip,
    });

    const token = signSessionToken({
      sub: doctor.id,
      role: doctor.role,
      name: doctor.name,
      email: doctor.email,
    });
    setAuthCookie(res, token);

    res.status(201).json({
      user: doctor,
      token,
      receptionistCreated: Boolean(receptionist),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password are required' });
      return;
    }
    const { email, password } = parsed.data;
    const store = getClinicStore();
    const user = await store.findUserByEmail(email);

    // Also support env override for Doctor login if configured
    const envDocEmail = process.env.DOCTOR_EMAIL?.trim().toLowerCase();
    const envDocPass = process.env.DOCTOR_PASSWORD?.trim();
    const matchesEnvOverride =
      Boolean(envDocEmail && envDocPass && email.trim().toLowerCase() === envDocEmail && password === envDocPass);

    if (!user || (!matchesEnvOverride && !verifyPassword(password, user.passwordHash))) {
      await store.createAuditLog({
        action: 'LOGIN_FAILED',
        entityType: 'AUTH',
        details: `Failed login attempt for ${email}`,
        ipAddress: req.ip,
      });
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    if (!user.active) {
      res.status(403).json({ error: 'This account has been disabled by the clinic administrator' });
      return;
    }

    const token = signSessionToken({
      sub: user.id,
      role: user.role,
      name: user.name,
      email: user.email,
    });
    setAuthCookie(res, token);

    await store.createAuditLog({
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: 'LOGIN_SUCCESS',
      entityType: 'AUTH',
      entityId: user.id,
      details: `${user.role} signed in`,
      ipAddress: req.ip,
    });

    const { passwordHash: _ignored, ...safeUser } = user;
    res.json({ user: safeUser, token });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', authenticateRequest, async (req: AuthenticatedRequest, res) => {
  const store = getClinicStore();
  if (req.authUser) {
    await store
      .createAuditLog({
        userId: req.authUser.id,
        userName: req.authUser.name,
        userRole: req.authUser.role,
        action: 'LOGOUT',
        entityType: 'AUTH',
        entityId: req.authUser.id,
        details: `${req.authUser.role} signed out`,
        ipAddress: req.ip,
      })
      .catch(() => undefined);
  }
  clearAuthCookie(res);
  res.json({ ok: true });
});

router.get('/me', authenticateRequest, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { passwordHash: _ignored, ...safeUser } = user;
  const freshToken =
    req.authToken ||
    signSessionToken({
      sub: user.id,
      role: user.role,
      name: user.name,
      email: user.email,
    });
  res.json({ user: safeUser, token: freshToken });
});

export default router;
