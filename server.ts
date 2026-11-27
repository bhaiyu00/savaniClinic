import http from 'node:http';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { createServer as createViteServer } from 'vite';
import { initializeClinicStore } from './src/server/db/index.js';
import { initSocketServer } from './src/server/realtime/socket.js';
import analyticsRoutes from './src/server/routes/analytics.js';
import appointmentRoutes from './src/server/routes/appointments.js';
import authRoutes from './src/server/routes/auth.js';
import consultationRoutes from './src/server/routes/consultations.js';
import notificationRoutes from './src/server/routes/notifications.js';
import patientRoutes from './src/server/routes/patients.js';
import pharmacyRoutes from './src/server/routes/pharmacy.js';
import prescriptionRoutes from './src/server/routes/prescriptions.js';
import settingsRoutes from './src/server/routes/settings.js';
import whatsappRoutes from './src/server/routes/whatsapp.js';

dotenv.config();

async function startServer() {
  await initializeClinicStore();

  const app = express();
  app.set('trust proxy', 1);

  const httpServer = http.createServer(app);
  initSocketServer(httpServer);

  app.use(cookieParser());
  app.use(
    express.json({
      limit: '2mb',
      verify: (req: any, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication requests, please try again shortly.' },
  });

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 240,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Rate limit exceeded, please slow down.' },
  });

  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/bootstrap', authLimiter);
  app.use('/api', apiLimiter);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'savani-clinic' });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/patients', patientRoutes);
  app.use('/api/appointments', appointmentRoutes);
  app.use('/api/consultations', consultationRoutes);
  app.use('/api/prescriptions', prescriptionRoutes);
  app.use('/api/pharmacy', pharmacyRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/whatsapp', whatsappRoutes);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[Server Error]', err);
    if (!res.headersSent) {
      res.status(err?.status || 500).json({ error: err?.message || 'Internal server error' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`[Savani Clinic] Server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Savani Clinic server:', err);
  process.exit(1);
});
