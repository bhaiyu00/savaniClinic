import type { NextFunction, Request, Response } from 'express';
import { getClinicStore } from '../db/index.js';
import type { StoredUser } from '../db/types.js';
import type { UserRole } from '../../shared/types.js';
import { verifySessionToken } from '../utils/crypto.js';

export interface AuthenticatedRequest extends Request {
  authUser?: StoredUser;
  authToken?: string;
}

export const AUTH_COOKIE_NAME = 'savani_token';

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: 12 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
  });
}

function isTrustedMutationRequest(req: Request): boolean {
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') {
    return true;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return false;
}

export async function authenticateRequest(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
    const cookieToken = req.cookies?.[AUTH_COOKIE_NAME] as string | undefined;

    const token = bearerToken || cookieToken;
    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    // If authenticating via cookie on state-mutating request, verify Origin or X-Requested-With
    if (!bearerToken && cookieToken && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
      if (!isTrustedMutationRequest(req)) {
        res.status(403).json({ error: 'Cross-site request validation failed' });
        return;
      }
    }

    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Session expired or invalid token' });
      return;
    }

    const store = getClinicStore();
    const user = await store.findUserById(payload.sub);
    if (!user || !user.active) {
      res.status(401).json({ error: 'Account inactive or not found' });
      return;
    }

    req.authUser = user;
    req.authToken = token;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!allowedRoles.includes(user.role)) {
      const store = getClinicStore();
      await store
        .createAuditLog({
          userId: user.id,
          userName: user.name,
          userRole: user.role,
          action: 'UNAUTHORIZED_ACCESS_ATTEMPT',
          entityType: 'API_ROUTE',
          details: `Blocked ${user.role} from accessing ${req.method} ${req.originalUrl}`,
          ipAddress: req.ip,
        })
        .catch(() => undefined);
      res.status(403).json({ error: 'Access denied: insufficient permissions for this resource' });
      return;
    }
    next();
  };
}
