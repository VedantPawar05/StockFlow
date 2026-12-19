import { NextResponse } from 'next/server';
import { query } from './db';

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSec: number;
  remaining: number;
  limit: number;
  backend: 'postgres' | 'memory-fallback';
  backendError?: boolean;
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
const DEFAULT_CLEANUP_BATCH_LIMIT = 500;

const globalForRateLimit = globalThis as unknown as {
  stockflowRateLimits?: Map<string, RateLimitBucket>;
  stockflowLastRlWarnAt?: number;
  stockflowLastRlCleanupAt?: number;
  stockflowRlCleanupInFlight?: boolean;
};

function getMemoryStore(): Map<string, RateLimitBucket> {
  if (!globalForRateLimit.stockflowRateLimits) {
    globalForRateLimit.stockflowRateLimits = new Map();
  }
  return globalForRateLimit.stockflowRateLimits;
}

/**
 * Deletes a bounded batch of expired rate-limit buckets using `idx_rate_limits_expires_at`
 * to prevent unbounded table growth without locking the table.
 */
export async function cleanupExpiredRateLimits(
  batchLimit = DEFAULT_CLEANUP_BATCH_LIMIT
): Promise<number> {
  if (!process.env.DATABASE_URL) return 0;
  const safeLimit = Math.max(1, Math.min(5000, Math.floor(batchLimit)));
  const res = await query(
    `WITH expired AS (
       SELECT rate_key, window_start
       FROM public.rate_limits
       WHERE expires_at < now()
       ORDER BY expires_at ASC
       LIMIT $1
     )
     DELETE FROM public.rate_limits rl
     USING expired
     WHERE rl.rate_key = expired.rate_key
       AND rl.window_start = expired.window_start`,
    [safeLimit]
  );
  return res.rowCount || 0;
}

function maybeScheduleCleanup(): void {
  const now = Date.now();
  const lastRun = globalForRateLimit.stockflowLastRlCleanupAt || 0;
  if (globalForRateLimit.stockflowRlCleanupInFlight || now - lastRun < CLEANUP_INTERVAL_MS) {
    return;
  }

  globalForRateLimit.stockflowLastRlCleanupAt = now;
  globalForRateLimit.stockflowRlCleanupInFlight = true;
  void cleanupExpiredRateLimits()
    .catch(() => {})
    .finally(() => {
      globalForRateLimit.stockflowRlCleanupInFlight = false;
    });
}

/**
 * Process-local fixed-window fallback used for non-critical endpoints when
 * PostgreSQL is unavailable (unless `failClosed: true` is configured).
 */
export function checkRateLimitMemory(
  key: string,
  maxAttempts: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const store = getMemoryStore();

  // Prune stale local buckets opportunistically to prevent unbounded map growth
  if (store.size > 5000) {
    store.forEach((b, k) => {
      if (b.resetAt <= now) store.delete(k);
    });
  }

  const existing = store.get(key);

  if (!existing || existing.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      retryAfterSec: 0,
      remaining: Math.max(0, maxAttempts - 1),
      limit: maxAttempts,
      backend: 'memory-fallback',
    };
  }

  if (existing.count >= maxAttempts) {
    const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return {
      allowed: false,
      retryAfterSec,
      remaining: 0,
      limit: maxAttempts,
      backend: 'memory-fallback',
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    retryAfterSec: 0,
    remaining: Math.max(0, maxAttempts - existing.count),
    limit: maxAttempts,
    backend: 'memory-fallback',
  };
}

/**
 * Shared, multi-instance PostgreSQL rate limiter backed by `public.rate_limits`.
 *
 * Policy:
 * - Sensitive auth/invite/upload endpoints pass `{ failClosed: true }` so DB outages
 *   cannot be abused to bypass rate limits.
 * - Authenticated workspace endpoints pass `{ failClosed: false }` (default) and fall
 *   back cleanly to `checkRateLimitMemory()` when PostgreSQL rate limiting is unavailable.
 */
export async function checkRateLimit(
  key: string,
  maxAttempts: number,
  windowMs: number,
  options?: { failClosed?: boolean }
): Promise<RateLimitResult> {
  const windowSec = Math.max(1, Math.ceil(windowMs / 1000));

  try {
    if (!process.env.DATABASE_URL) {
      throw new Error('DATABASE_URL not configured');
    }

    const res = await query<{ hit_count: number; retry_after_sec: number }>(
      `WITH bucket AS (
         SELECT
           to_timestamp(floor(extract(epoch FROM now()) / $2) * $2) AS ws,
           to_timestamp((floor(extract(epoch FROM now()) / $2) + 1) * $2) AS exp
       )
       INSERT INTO public.rate_limits (rate_key, window_start, hit_count, expires_at)
       SELECT $1, ws, 1, exp FROM bucket
       ON CONFLICT (rate_key, window_start)
       DO UPDATE SET hit_count = public.rate_limits.hit_count + 1
       RETURNING
         hit_count,
         GREATEST(1, CEIL(EXTRACT(EPOCH FROM (expires_at - now()))))::int AS retry_after_sec`,
      [key, windowSec]
    );

    maybeScheduleCleanup();

    const row = res.rows[0];
    const hitCount = Number(row?.hit_count || 1);
    const retryAfterSec = Number(row?.retry_after_sec || windowSec);
    const allowed = hitCount <= maxAttempts;

    return {
      allowed,
      retryAfterSec: allowed ? 0 : Math.max(1, retryAfterSec),
      remaining: Math.max(0, maxAttempts - hitCount),
      limit: maxAttempts,
      backend: 'postgres',
    };
  } catch (err) {
    const now = Date.now();
    if (!globalForRateLimit.stockflowLastRlWarnAt || now - globalForRateLimit.stockflowLastRlWarnAt > 60_000) {
      globalForRateLimit.stockflowLastRlWarnAt = now;
      console.warn(
        '[RateLimit Fallback]',
        err instanceof Error ? err.message : 'Shared PostgreSQL rate limiter unavailable; using fallback policy.'
      );
    }

    if (options?.failClosed) {
      return {
        allowed: false,
        retryAfterSec: 30,
        remaining: 0,
        limit: maxAttempts,
        backend: 'memory-fallback',
        backendError: true,
      };
    }

    return checkRateLimitMemory(key, maxAttempts, windowMs);
  }
}

export function rateLimitResponse(
  retryAfterSec: number,
  message = `Too many requests. Try again in ${retryAfterSec}s.`,
  status = 429
): NextResponse {
  return NextResponse.json(
    { error: message },
    {
      status,
      headers: {
        'Retry-After': String(Math.max(1, retryAfterSec)),
      },
    }
  );
}

export function rateLimitErrorResponse(
  rl: RateLimitResult,
  limitMessage?: string
): NextResponse {
  if (rl.backendError) {
    return rateLimitResponse(
      rl.retryAfterSec,
      'Security rate-limit store temporarily unavailable. Please try again shortly.',
      503
    );
  }
  return rateLimitResponse(
    rl.retryAfterSec,
    limitMessage || `Too many requests. Try again in ${rl.retryAfterSec}s.`,
    429
  );
}

const IPV4_RE = /^(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const IPV6_RE = /^[0-9a-fA-F:]{2,39}$/;

function normalizeIpToken(raw: string): string | null {
  let token = raw.trim();
  if (!token || token.length > 45) return null;
  if (token.startsWith('::ffff:')) {
    token = token.slice(7);
  }
  if (IPV4_RE.test(token)) return token;
  if (token.includes(':') && IPV6_RE.test(token)) return token.toLowerCase();
  return null;
}

/**
 * Extracts a client IP while resisting untrusted proxy header spoofing:
 * - Proxy headers (`x-forwarded-for`, `x-real-ip`) are ignored unless `TRUST_PROXY=true`
 *   or `TRUST_PROXY_HOPS >= 1` is explicitly configured in the deployment environment.
 * - When trusted, `x-forwarded-for` is indexed from the right edge (`len - hops`) so
 *   attacker-forged left-side entries cannot bypass rate limits.
 */
export function getClientIp(request: Request): string {
  const configuredHops = Number(process.env.TRUST_PROXY_HOPS || 0);
  const trustProxy = process.env.TRUST_PROXY === 'true' || configuredHops > 0;

  if (!trustProxy) {
    return 'direct';
  }

  const hops = Math.max(1, Math.floor(configuredHops || 1));
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const validIps = xff
      .split(',')
      .map(normalizeIpToken)
      .filter((v): v is string => v !== null);
    if (validIps.length > 0) {
      return validIps[Math.max(0, validIps.length - hops)];
    }
  }

  const xRealIp = request.headers.get('x-real-ip');
  if (xRealIp) {
    const normalized = normalizeIpToken(xRealIp);
    if (normalized) return normalized;
  }

  return 'direct';
}
