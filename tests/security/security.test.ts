import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import {
  attachSessionCookies,
  clearSessionCookies,
  hashPassword,
  verifyCsrfRequest,
  verifyPassword,
} from '@/lib/server/auth';
import { checkRateLimit } from '@/lib/server/rate-limit';
import { storeCompanyFile } from '@/lib/server/storage-provider';

const SRC_ROOT = path.resolve(__dirname, '../../src');

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe('Security Static & Unit Checks', () => {
  it('contains zero residual Supabase imports or hardcoded secrets in src/', () => {
    const files = walkFiles(SRC_ROOT);
    expect(files.length).toBeGreaterThan(10);

    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8');
      expect(text).not.toMatch(/@supabase\//i);
      expect(text).not.toMatch(/supabase\.co/i);
      expect(text).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY/);
    }
  });

  it('never leaks DATABASE_URL or SESSION_SECRET into client components', () => {
    const files = walkFiles(SRC_ROOT);
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8');
      if (text.includes("'use client'") || text.includes('"use client"')) {
        expect(text).not.toContain('DATABASE_URL');
        expect(text).not.toContain('SESSION_SECRET');
        expect(text).not.toContain("from 'pg'");
      }
    }
  });

  it('hashes passwords with bcrypt and never stores plain text', async () => {
    const hash = await hashPassword('StrongPass!23');
    expect(hash).not.toContain('StrongPass!23');
    expect(hash.startsWith('$2')).toBe(true);
    expect(await verifyPassword('StrongPass!23', hash)).toBe(true);
    expect(await verifyPassword('WrongPass!23', hash)).toBe(false);
  });

  it('sets httpOnly, sameSite=lax on session cookie and clears both cookies on logout', () => {
    const res = NextResponse.json({ ok: true });
    attachSessionCookies(res, 'raw-sess-tok', 'csrf-tok', new Date(Date.now() + 60_000));
    const sess = res.cookies.get('stockflow_session');
    const csrf = res.cookies.get('stockflow_csrf');

    expect(sess?.httpOnly).toBe(true);
    expect(sess?.sameSite).toBe('lax');
    expect(sess?.value).toBe('raw-sess-tok');
    expect(csrf?.httpOnly).toBe(false);
    expect(csrf?.value).toBe('csrf-tok');

    const logoutRes = NextResponse.json({ ok: true });
    clearSessionCookies(logoutRes);
    expect(logoutRes.cookies.get('stockflow_session')?.value).toBe('');
    expect(logoutRes.cookies.get('stockflow_session')?.maxAge).toBe(0);
    expect(logoutRes.cookies.get('stockflow_csrf')?.maxAge).toBe(0);
  });

  it('rejects missing, mismatched, and cross-origin CSRF requests while allowing matching requests', () => {
    const mockSession = {
      sessionId: 's1',
      userId: 'u1',
      email: 'a@b.com',
      fullName: 'A',
      emailVerified: true,
      isActive: true,
      companyId: 'c1',
      role: 'owner' as const,
      csrfToken: 'expected-csrf-secret-token',
    };

    const noHeader = new Request('http://localhost:3000/api/items', { method: 'POST' });
    expect(() => verifyCsrfRequest(noHeader, mockSession)).toThrow(/CSRF/i);

    const wrongHeader = new Request('http://localhost:3000/api/items', {
      method: 'POST',
      headers: { 'x-csrf-token': 'wrong' },
    });
    expect(() => verifyCsrfRequest(wrongHeader, mockSession)).toThrow(/CSRF/i);

    const crossOrigin = new Request('http://localhost:3000/api/items', {
      method: 'POST',
      headers: {
        'x-csrf-token': 'expected-csrf-secret-token',
        origin: 'https://evil.example',
        host: 'localhost:3000',
      },
    });
    expect(() => verifyCsrfRequest(crossOrigin, mockSession)).toThrow(/Cross-origin/i);

    const valid = new Request('http://localhost:3000/api/items', {
      method: 'POST',
      headers: {
        'x-csrf-token': 'expected-csrf-secret-token',
        origin: 'http://localhost:3000',
        host: 'localhost:3000',
      },
    });
    expect(() => verifyCsrfRequest(valid, mockSession)).not.toThrow();
  });

  it('rejects unsafe SVG uploads containing script tags, event handlers, or javascript URIs', async () => {
    const base = { companyId: 'c1', userId: 'u1', fileName: 'logo.svg', mimeType: 'image/svg+xml' };
    await expect(
      storeCompanyFile({
        ...base,
        buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      })
    ).rejects.toThrow(/image format/i);

    await expect(
      storeCompanyFile({
        ...base,
        buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'),
      })
    ).rejects.toThrow(/image format/i);

    await expect(
      storeCompanyFile({
        ...base,
        buffer: Buffer.from('<svg><a href="javascript:alert(1)">x</a></svg>'),
      })
    ).rejects.toThrow(/image format/i);

    await expect(
      storeCompanyFile({
        ...base,
        fileName: 'fake.png',
        mimeType: 'image/png',
        buffer: Buffer.from('not-a-real-png'),
      })
    ).rejects.toThrow(/image format/i);
  });

  it('enforces per-key rate limiting cleanly', () => {
    const key = `sec-rl-${Date.now()}`;
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    const third = checkRateLimit(key, 2, 60_000);
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSec).toBeGreaterThan(0);
  });
});
