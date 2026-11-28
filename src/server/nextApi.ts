import { initializeClinicStore, getClinicStore } from './db/index';
import { AUTH_COOKIE_NAME } from './constants';
import type { StoredUser } from './db/types';
import type { UserRole } from '../shared/types';
import { verifySessionToken } from './utils/crypto';

let storeInitialization: Promise<unknown> | undefined;
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

export async function ensureClinicStore(): Promise<void> {
  storeInitialization ??= initializeClinicStore();
  await storeInitialization;
}

export function json(data: unknown, status = 200, headers?: HeadersInit): Response {
  const resultHeaders = new Headers(headers);
  resultHeaders.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(data), { status, headers: resultHeaders });
}

export function text(data: string, status = 200, headers?: HeadersInit): Response {
  return new Response(data, { status, headers });
}

export function requestIp(request: Request): string | undefined {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim();
  return request.headers.get('x-real-ip') || undefined;
}

export function enforceApiRateLimits(request: Request): Response | undefined {
  const url = new URL(request.url);
  if (url.pathname !== '/api' && !url.pathname.startsWith('/api/')) return undefined;
  const ip = requestIp(request) || 'unknown';
  const now = Date.now();
  const authRoute = ['/api/auth/login', '/api/auth/bootstrap'].some(
    (route) => url.pathname === route || url.pathname.startsWith(`${route}/`),
  );
  const limits = authRoute
    ? [{ key: `auth:${ip}`, max: 60, windowMs: 15 * 60 * 1000, message: 'Too many authentication requests, please try again shortly.' }]
    : [];
  limits.push({ key: `api:${ip}`, max: 240, windowMs: 60 * 1000, message: 'Rate limit exceeded, please slow down.' });
  for (const limit of limits) {
    let bucket = rateLimitBuckets.get(limit.key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + limit.windowMs };
      rateLimitBuckets.set(limit.key, bucket);
    }
    bucket.count += 1;
    const remaining = Math.max(0, limit.max - bucket.count);
    const resetSeconds = Math.max(0, Math.ceil((bucket.resetAt - now) / 1000));
    const headers = {
      'RateLimit-Policy': `${limit.max};w=${Math.ceil(limit.windowMs / 1000)}`,
      RateLimit: `limit=${limit.max}, remaining=${remaining}, reset=${resetSeconds}`,
      'Retry-After': String(resetSeconds),
    };
    if (bucket.count > limit.max) return json({ error: limit.message }, 429, headers);
  }
  if (rateLimitBuckets.size > 10000) {
    for (const [key, bucket] of rateLimitBuckets) if (bucket.resetAt <= now) rateLimitBuckets.delete(key);
  }
  return undefined;
}

export async function readJson(request: Request): Promise<any> {
  const contentType = request.headers.get('content-type')?.toLowerCase() || '';
  if (!contentType.includes('application/json') && !contentType.includes('+json')) return undefined;
  const length = Number(request.headers.get('content-length') || 0);
  if (length > 2 * 1024 * 1024) throw Object.assign(new Error('request entity too large'), { status: 413 });
  let raw: ArrayBuffer;
  try {
    raw = await request.arrayBuffer();
  } catch {
    throw Object.assign(new Error('Invalid request body'), { status: 400 });
  }
  if (raw.byteLength > 2 * 1024 * 1024) throw Object.assign(new Error('request entity too large'), { status: 413 });
  try {
    return JSON.parse(new TextDecoder().decode(raw));
  } catch {
    throw Object.assign(new Error('Invalid JSON'), { status: 400 });
  }
}

export function authCookie(token: string, clear = false): string {
  const base = `${AUTH_COOKIE_NAME}=`;
  if (clear) {
    return `${base}; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=None; Partitioned`;
  }
  return `${base}${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=43200`;
}

export interface ApiContext {
  request: Request;
  user?: StoredUser;
  token?: string;
  ipAddress?: string;
  url: URL;
  params: string[];
}

function isTrustedMutationRequest(request: Request, url: URL): boolean {
  if (request.headers.get('x-requested-with') === 'XMLHttpRequest') return true;
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || url.host;
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function authenticate(request: Request, url: URL): Promise<
  | { user: StoredUser; token: string }
  | { response: Response }
> {
  const authorization = request.headers.get('authorization');
  const bearer = authorization?.startsWith('Bearer ') ? authorization.slice(7).trim() : undefined;
  const cookie = request.headers
    .get('cookie')
    ?.split(';')
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${AUTH_COOKIE_NAME}=`))
    ?.slice(AUTH_COOKIE_NAME.length + 1);
  let cookieToken: string | undefined;
  try {
    cookieToken = cookie ? decodeURIComponent(cookie) : undefined;
  } catch {
    cookieToken = cookie;
  }
  const token = bearer || cookieToken;

  if (!token) return { response: json({ error: 'Authentication required' }, 401) };
  if (!bearer && cookieToken && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method.toUpperCase())) {
    if (!isTrustedMutationRequest(request, url)) {
      return { response: json({ error: 'Cross-site request validation failed' }, 403) };
    }
  }
  const payload = verifySessionToken(token);
  if (!payload) return { response: json({ error: 'Session expired or invalid token' }, 401) };

  const store = getClinicStore();
  const user = await store.findUserById(payload.sub);
  if (!user || !user.active) return { response: json({ error: 'Account inactive or not found' }, 401) };
  return { user, token };
}

export async function requireRoles(
  context: ApiContext,
  allowedRoles: UserRole[],
): Promise<Response | undefined> {
  if (!context.user) return json({ error: 'Authentication required' }, 401);
  if (!allowedRoles.includes(context.user.role)) {
    const store = getClinicStore();
    await store
      .createAuditLog({
        userId: context.user.id,
        userName: context.user.name,
        userRole: context.user.role,
        action: 'UNAUTHORIZED_ACCESS_ATTEMPT',
        entityType: 'API_ROUTE',
        details: `Blocked ${context.user.role} from accessing ${context.request.method} ${context.url.pathname}${context.url.search}`,
        ipAddress: context.ipAddress,
      })
      .catch(() => undefined);
    return json({ error: 'Access denied: insufficient permissions for this resource' }, 403);
  }
  return undefined;
}

export type ApiAction = (context: ApiContext) => Promise<Response>;

export async function runApi(
  request: Request,
  action: ApiAction,
  options: { authenticated?: boolean; roles?: UserRole[] } = {},
): Promise<Response> {
  try {
    await ensureClinicStore();
    const url = new URL(request.url);
    const context: ApiContext = {
      request,
      url,
      params: url.pathname.replace(/\/+$/, '').split('/').filter(Boolean).map(decodeURIComponent),
      ipAddress: requestIp(request),
    };

    if (options.authenticated || options.roles?.length) {
      const result = await authenticate(request, url);
      if ('response' in result) return result.response;
      context.user = result.user;
      context.token = result.token;
    }
    if (options.roles?.length) {
      const denied = await requireRoles(context, options.roles);
      if (denied) return denied;
    }
    return await action(context);
  } catch (error: any) {
    console.error('[Server Error]', error);
    return json({ error: error?.message || 'Internal server error' }, error?.status || 500);
  }
}
