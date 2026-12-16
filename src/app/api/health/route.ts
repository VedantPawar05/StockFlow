import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await query('SELECT 1');
    return NextResponse.json({ status: 'ok', database: 'postgresql' });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Database connection failed';
    return NextResponse.json({ status: 'error', error: msg }, { status: 503 });
  }
}
