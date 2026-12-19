import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { query } from './db';
import { UserRole } from '@/types/database';

export const SESSION_COOKIE_NAME = 'stockflow_session';
export const CSRF_COOKIE_NAME = 'stockflow_csrf';
const SESSION_TTL_DAYS = Number(process.env.SESSION_TTL_DAYS || 7);

export interface AuthSession {
  sessionId: string;
  userId: string;
  email: string;
  fullName: string;
  emailVerified: boolean;
  isActive: boolean;
  companyId: string | null;
  role: UserRole | null;
  csrfToken: string;
}

const DEV_FALLBACK_SESSION_SECRET = 'dev-insecure-session-secret-change-in-prod';

export function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET?.trim();
  if (process.env.NODE_ENV === 'production') {
    if (!secret || secret === DEV_FALLBACK_SESSION_SECRET) {
      throw new Error(
        'Server configuration error: SESSION_SECRET environment variable must be set to a strong secret in production.'
      );
    }
    return secret;
  }
  return secret || DEV_FALLBACK_SESSION_SECRET;
}

export function hashToken(rawToken: string): string {
  const secret = getSessionSecret();
  return crypto.createHmac('sha256', secret).update(rawToken).digest('hex');
}

export function generateRandomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export async function createSession(params: {
  userId: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<{ rawToken: string; csrfToken: string; expiresAt: Date }> {
  const rawToken = generateRandomToken(32);
  const tokenHash = hashToken(rawToken);
  const csrfToken = generateRandomToken(24);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86400000);

  await query(
    `INSERT INTO public.sessions (user_id, token_hash, csrf_token, expires_at, ip_address, user_agent)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      params.userId,
      tokenHash,
      csrfToken,
      expiresAt.toISOString(),
      params.ipAddress || null,
      params.userAgent || null,
    ]
  );

  return { rawToken, csrfToken, expiresAt };
}

export function attachSessionCookies(
  response: NextResponse,
  rawToken: string,
  csrfToken: string,
  expiresAt: Date
): void {
  const isProd = process.env.NODE_ENV === 'production';

  response.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    path: '/',
    expires: expiresAt,
  });

  response.cookies.set(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    sameSite: 'lax',
    secure: isProd,
    path: '/',
    expires: expiresAt,
  });
}

export function clearSessionCookies(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  response.cookies.set(CSRF_COOKIE_NAME, '', {
    httpOnly: false,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export async function deleteSessionByRawToken(rawToken: string): Promise<void> {
  const tokenHash = hashToken(rawToken);
  await query(`DELETE FROM public.sessions WHERE token_hash = $1`, [tokenHash]);
}

export async function getAuthSession(): Promise<AuthSession | null> {
  const cookieStore = cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return null;

  const tokenHash = hashToken(rawToken);

  const res = await query<{
    session_id: string;
    user_id: string;
    email: string;
    full_name: string;
    email_verified: boolean;
    is_active: boolean;
    csrf_token: string;
    expires_at: string;
    company_id: string | null;
    role: UserRole | null;
    profile_name: string | null;
  }>(
    `SELECT
        s.id AS session_id,
        u.id AS user_id,
        u.email,
        u.full_name,
        u.email_verified,
        u.is_active,
        s.csrf_token,
        s.expires_at,
        p.company_id,
        p.role,
        p.full_name AS profile_name
     FROM public.sessions s
     JOIN public.users u ON u.id = s.user_id
     LEFT JOIN public.profiles p ON p.id = u.id
     WHERE s.token_hash = $1
     LIMIT 1`,
    [tokenHash]
  );

  const row = res.rows[0];
  if (!row) return null;

  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await query(`DELETE FROM public.sessions WHERE id = $1`, [row.session_id]);
    return null;
  }

  if (!row.is_active) {
    return null;
  }

  return {
    sessionId: row.session_id,
    userId: row.user_id,
    email: row.email,
    fullName: row.profile_name || row.full_name,
    emailVerified: row.email_verified,
    isActive: row.is_active,
    companyId: row.company_id,
    role: row.role,
    csrfToken: row.csrf_token,
  };
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function verifyCsrfRequest(request: Request, session: AuthSession): void {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return;

  const headerToken = request.headers.get('x-csrf-token') || '';
  const a = Buffer.from(headerToken, 'utf8');
  const b = Buffer.from(session.csrfToken || '', 'utf8');
  if (a.length === 0 || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new HttpError(403, 'Invalid or missing CSRF token.');
  }

  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  if (origin && host) {
    let originHost = '';
    try {
      originHost = new URL(origin).host;
    } catch {
      throw new HttpError(403, 'Invalid request origin.');
    }
    if (originHost !== host) {
      throw new HttpError(403, 'Cross-origin request rejected.');
    }
  }
}

export async function requireAuth(
  request: Request,
  options?: {
    requireCompany?: boolean;
    allowedRoles?: UserRole[];
    skipCsrf?: boolean;
  }
): Promise<AuthSession> {
  const session = await getAuthSession();
  if (!session) {
    throw new HttpError(401, 'Authentication required.');
  }

  if (!options?.skipCsrf) {
    verifyCsrfRequest(request, session);
  }

  if (options?.requireCompany !== false) {
    if (!session.companyId || !session.role) {
      throw new HttpError(403, 'Company workspace onboarding required.');
    }
    if (options?.allowedRoles && !options.allowedRoles.includes(session.role)) {
      throw new HttpError(403, 'You do not have permission to perform this action.');
    }
  }

  return session;
}

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof HttpError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  const pgErr = err as { code?: string; message?: string };
  if (pgErr?.code === '23505') {
    return NextResponse.json({ error: pgErr.message || 'Duplicate record conflict.' }, { status: 409 });
  }
  if (pgErr?.code === '23503') {
    return NextResponse.json(
      { error: 'Record cannot be deleted because it is referenced by other transactions.' },
      { status: 409 }
    );
  }
  const msg = err instanceof Error ? err.message : 'Internal server error.';
  return NextResponse.json({ error: msg }, { status: 500 });
}
