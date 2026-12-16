import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { query } from './db';
import { HttpError } from './auth';

const ALLOWED_MIME_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
};

const MAX_UPLOAD_BYTES = 512 * 1024; // 512 KB

function getLocalStorageRoot(): string {
  const configured = process.env.STORAGE_LOCAL_DIR || './storage/uploads';
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(process.cwd(), configured);
}

function validateMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (mimeType === 'image/png') {
    return buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/webp') {
    return buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  }
  if (mimeType === 'image/svg+xml') {
    const fullText = buffer.toString('utf8').toLowerCase();
    return (
      fullText.includes('<svg') &&
      !fullText.includes('<script') &&
      !fullText.includes('<foreignobject') &&
      !/\son[a-z]+\s*=/i.test(fullText) &&
      !fullText.includes('javascript:')
    );
  }
  return false;
}

export async function storeCompanyFile(params: {
  companyId: string;
  userId: string;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}): Promise<{ storageKey: string; url: string; mimeType: string; sizeBytes: number }> {
  const ext = ALLOWED_MIME_TYPES[params.mimeType];
  if (!ext) {
    throw new HttpError(400, 'Unsupported file type. Allowed: PNG, JPG, WEBP, SVG.');
  }
  if (params.buffer.length === 0) {
    throw new HttpError(400, 'Uploaded file is empty.');
  }
  if (params.buffer.length > MAX_UPLOAD_BYTES) {
    throw new HttpError(400, 'File exceeds maximum allowed size of 512 KB.');
  }
  if (!validateMagicBytes(params.buffer, params.mimeType)) {
    throw new HttpError(400, 'File contents do not match declared image format.');
  }

  const driver = process.env.STORAGE_DRIVER || 'local';
  if (driver !== 'local') {
    throw new HttpError(501, `Storage driver "${driver}" is not configured.`);
  }

  const uniqueName = `${crypto.randomUUID()}.${ext}`;
  const storageKey = `${params.companyId}/${uniqueName}`;
  const root = getLocalStorageRoot();
  const fullPath = path.resolve(root, params.companyId, uniqueName);

  if (!fullPath.startsWith(root + path.sep)) {
    throw new HttpError(400, 'Invalid storage path.');
  }

  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, params.buffer);

  await query(
    `INSERT INTO public.uploaded_files (company_id, storage_key, original_name, mime_type, size_bytes, created_by)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [params.companyId, storageKey, params.fileName.slice(0, 200), params.mimeType, params.buffer.length, params.userId]
  );

  return {
    storageKey,
    url: `/api/files/${storageKey}`,
    mimeType: params.mimeType,
    sizeBytes: params.buffer.length,
  };
}

export async function readCompanyFile(
  companyId: string,
  storageKey: string
): Promise<{ buffer: Buffer; mimeType: string; originalName: string }> {
  if (!storageKey.startsWith(`${companyId}/`) || storageKey.includes('..')) {
    throw new HttpError(403, 'Access denied to requested file.');
  }

  const metaRes = await query<{ mime_type: string; original_name: string }>(
    `SELECT mime_type, original_name FROM public.uploaded_files WHERE company_id = $1 AND storage_key = $2 LIMIT 1`,
    [companyId, storageKey]
  );
  const meta = metaRes.rows[0];
  if (!meta) {
    throw new HttpError(404, 'File not found.');
  }

  const root = getLocalStorageRoot();
  const fullPath = path.resolve(root, storageKey);
  if (!fullPath.startsWith(root + path.sep)) {
    throw new HttpError(403, 'Invalid file path.');
  }

  try {
    const buffer = await fs.readFile(fullPath);
    return { buffer, mimeType: meta.mime_type, originalName: meta.original_name };
  } catch {
    throw new HttpError(404, 'Stored file missing on disk.');
  }
}

export async function deleteCompanyFile(companyId: string, storageKey: string): Promise<void> {
  if (!storageKey.startsWith(`${companyId}/`) || storageKey.includes('..')) {
    throw new HttpError(403, 'Access denied to requested file.');
  }

  const delRes = await query(
    `DELETE FROM public.uploaded_files WHERE company_id = $1 AND storage_key = $2 RETURNING storage_key`,
    [companyId, storageKey]
  );
  if (delRes.rowCount === 0) {
    throw new HttpError(404, 'File not found.');
  }

  const root = getLocalStorageRoot();
  const fullPath = path.resolve(root, storageKey);
  if (fullPath.startsWith(root + path.sep)) {
    await fs.unlink(fullPath).catch(() => undefined);
  }
}
