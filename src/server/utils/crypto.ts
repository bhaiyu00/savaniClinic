import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { UserRole } from '../../shared/types.js';

// Per securecoder-persona: read JWT_SECRET from env with an in-memory crypto.randomBytes(32) fallback
const IN_MEMORY_JWT_SECRET = crypto.randomBytes(32).toString('hex');

export function getJwtSecret(): string {
  const envSecret = process.env.JWT_SECRET?.trim();
  return envSecret && envSecret.length >= 16 ? envSecret : IN_MEMORY_JWT_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const expectedBuffer = Buffer.from(keyHex, 'hex');
  const actualBuffer = crypto.scryptSync(password, salt, 64);
  if (expectedBuffer.length !== actualBuffer.length) return false;
  return crypto.timingSafeEqual(expectedBuffer, actualBuffer);
}

export interface JwtSessionPayload {
  sub: string;
  role: UserRole;
  name: string;
  email: string;
  iat?: number;
  exp?: number;
}

export function signSessionToken(payload: Omit<JwtSessionPayload, 'iat' | 'exp'>): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: '12h' });
}

export function verifySessionToken(token: string): JwtSessionPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as JwtSessionPayload;
    if (!decoded || !decoded.sub || !decoded.role) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function verifyWhatsAppSignature(rawBody: Buffer, signatureHeader: string | undefined, appSecret: string): boolean {
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const providedSig = signatureHeader.slice('sha256='.length);
  const expectedSig = crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  const providedBuf = Buffer.from(providedSig, 'hex');
  const expectedBuf = Buffer.from(expectedSig, 'hex');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

export function generateId(prefix = ''): string {
  const raw = crypto.randomBytes(12).toString('hex');
  return prefix ? `${prefix}_${raw}` : raw;
}

export function cleanEnvSecret(raw?: string): string | undefined {
  if (!raw) return undefined;
  let cleaned = raw.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (!cleaned || /^MY_[A-Z0-9_]+$/.test(cleaned)) {
    return undefined;
  }
  return cleaned;
}

