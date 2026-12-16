import { NextResponse } from 'next/server';
import { handleApiError, requireAuth } from '@/lib/server/auth';
import { deleteCompanyFile, readCompanyFile } from '@/lib/server/storage-provider';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: { key: string[] } }
) {
  try {
    const session = await requireAuth(request, { skipCsrf: true });
    const storageKey = (params.key || []).join('/');
    const file = await readCompanyFile(session.companyId!, storageKey);

    return new NextResponse(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        'Content-Type': file.mimeType,
        'Content-Length': String(file.buffer.length),
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { key: string[] } }
) {
  try {
    const session = await requireAuth(request, { allowedRoles: ['owner', 'admin'] });
    const storageKey = (params.key || []).join('/');
    await deleteCompanyFile(session.companyId!, storageKey);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
