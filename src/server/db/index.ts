import path from 'node:path';
import mongoose from 'mongoose';
import { hashPassword } from '../utils/crypto.js';
import { MongoClinicStore } from './mongoStore.js';
import { SqliteClinicStore } from './sqliteStore.js';
import type { ClinicStore } from './types.js';

let storeInstance: ClinicStore | null = null;

function normalizeMongoUri(raw?: string): string | null {
  if (!raw) return null;
  let cleaned = raw.trim();
  if (!cleaned) return null;

  // Strip accidental key prefix if pasted as MONGODB_URI=...
  if (cleaned.startsWith('MONGODB_URI=')) {
    cleaned = cleaned.slice('MONGODB_URI='.length).trim();
  }

  // Strip accidental surrounding quotes
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  return cleaned || null;
}

export async function initializeClinicStore(): Promise<ClinicStore> {
  if (storeInstance) return storeInstance;

  const mongoUri = normalizeMongoUri(process.env.MONGODB_URI);
  if (mongoUri) {
    if (!/^mongodb(\+srv)?:\/\//i.test(mongoUri)) {
      console.warn(
        '[Savani Clinic DB] MONGODB_URI does not start with "mongodb://" or "mongodb+srv://". Falling back to embedded SQLite store.'
      );
    } else {
      try {
        await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
        storeInstance = new MongoClinicStore();
        console.log('[Savani Clinic DB] Connected to MongoDB via Mongoose');
      } catch (err) {
        console.warn(
          '[Savani Clinic DB] Failed to connect to MongoDB, falling back to embedded SQLite store:',
          err instanceof Error ? err.message : err
        );
      }
    }
  }

  if (!storeInstance) {
    const dbPath = path.resolve(process.cwd(), 'data', 'savani-clinic.db');
    storeInstance = new SqliteClinicStore(dbPath);
    console.log(`[Savani Clinic DB] Initialized persistent embedded SQLite store at ${dbPath}`);
  }

  // Optional env-configured Doctor account provisioning (never hardcoded)
  const envDocEmail = process.env.DOCTOR_EMAIL?.trim();
  const envDocPassword = process.env.DOCTOR_PASSWORD?.trim();
  if (envDocEmail && envDocPassword) {
    const existing = await storeInstance.findUserByEmail(envDocEmail);
    if (!existing) {
      const settings = await storeInstance.getSettings();
      await storeInstance.createUser({
        name: settings.doctorDisplayName || 'Dr. Savani',
        email: envDocEmail,
        passwordHash: hashPassword(envDocPassword),
        role: 'DOCTOR',
        qualification: settings.doctorQualification,
        registrationNumber: settings.doctorRegistrationNumber,
        specialization: 'General Medicine',
      });
    }
  }

  return storeInstance;
}

export function getClinicStore(): ClinicStore {
  if (!storeInstance) {
    throw new Error('ClinicStore has not been initialized yet');
  }
  return storeInstance;
}

export async function generateAvailableSlotsForDate(store: ClinicStore, date: string, doctorId: string): Promise<string[]> {
  const settings = await store.getSettings();
  const parsedDate = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsedDate.getTime())) return [];

  const dayOfWeek = parsedDate.getDay();
  if (!settings.workingDays.includes(dayOfWeek)) {
    return [];
  }

  const slots: string[] = [];
  const step = Math.max(5, settings.slotDurationMinutes || 15);

  const addRange = (startStr: string, endStr: string) => {
    const [sh, sm] = startStr.split(':').map(Number);
    const [eh, em] = endStr.split(':').map(Number);
    let cur = sh * 60 + sm;
    const end = eh * 60 + em;
    while (cur + step <= end) {
      const hh = String(Math.floor(cur / 60)).padStart(2, '0');
      const mm = String(cur % 60).padStart(2, '0');
      slots.push(`${hh}:${mm}`);
      cur += step;
    }
  };

  addRange(settings.morningStart, settings.morningEnd);
  addRange(settings.eveningStart, settings.eveningEnd);

  const booked = new Set(await store.getBookedSlots(date, doctorId));
  return slots.filter((s) => !booked.has(s));
}
