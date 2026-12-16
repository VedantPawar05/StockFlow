import { NextResponse } from 'next/server';
import { handleApiError, HttpError, requireAuth } from '@/lib/server/auth';
import { storeCompanyFile } from '@/lib/server/storage-provider';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, { allowedRoles: ['owner', 'admin'] });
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
