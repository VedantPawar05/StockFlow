import { NextResponse } from 'next/server';
import { handleApiError, HttpError, requireAuth } from '@/lib/server/auth';
import { storeCompanyFile } from '@/lib/server/storage-provider';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/server/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, { allowedRoles: ['owner', 'admin'] });
    const rl = await checkRateLimit(`file-upload:${session.companyId}`, 30, 15 * 60 * 1000, {
      failClosed: true,
    });
    if (!rl.allowed) {
      return rateLimitErrorResponse(rl);
    }
    const formData = await request.formData();
    const file = formData.get('file');

    if (!(file instanceof File)) {
      throw new HttpError(400, 'No file provided in upload request.');
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const stored = await storeCompanyFile({
      companyId: session.companyId!,
      userId: session.userId,
      fileName: file.name || 'upload.png',
      mimeType: file.type,
      buffer,
    });

    return NextResponse.json(stored, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
