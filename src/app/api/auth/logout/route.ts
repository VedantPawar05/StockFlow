import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  clearSessionCookies,
  deleteSessionByRawToken,
  getAuthSession,
  handleApiError,
  SESSION_COOKIE_NAME,
  verifyCsrfRequest,
} from '@/lib/server/auth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const session = await getAuthSession();
    if (session) {
      verifyCsrfRequest(request, session);
    }

    const rawToken = cookies().get(SESSION_COOKIE_NAME)?.value;
    if (rawToken) {
      await deleteSessionByRawToken(rawToken);
    }

    const response = NextResponse.json({ ok: true });
    clearSessionCookies(response);
    return response;
  } catch (err) {
    return handleApiError(err);
  }
}
