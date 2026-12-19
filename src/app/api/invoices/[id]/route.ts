import { NextResponse } from 'next/server';
import { query, withTransaction } from '@/lib/server/db';
import { handleApiError, HttpError, requireAuth } from '@/lib/server/auth';
import { normalizeInvoiceStatus } from '@/lib/server/accounting';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/server/rate-limit';
import { Invoice } from '@/types/database';
import { SaveInvoiceInput, saveInvoiceTransaction } from '@/lib/server/invoices';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await requireAuth(request, { skipCsrf: true });
    const res = await query<Invoice>(
      `SELECT inv.*,
              row_to_json(p.*) AS party,
              COALESCE(
                (SELECT json_agg(ii.* ORDER BY ii.created_at ASC)
                 FROM public.invoice_items ii
                 WHERE ii.invoice_id = inv.id),
                '[]'::json
              ) AS items
       FROM public.invoices inv
       LEFT JOIN public.parties p ON p.id = inv.party_id
       WHERE inv.id = $1 AND inv.company_id = $2
       LIMIT 1`,
      [params.id, session.companyId]
    );

    const inv = res.rows[0];
    if (!inv) throw new HttpError(404, 'Invoice not found.');

    return NextResponse.json({ invoice: normalizeInvoiceStatus(inv) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await requireAuth(request, {
      allowedRoles: ['owner', 'admin', 'accountant'],
    });
    const rl = await checkRateLimit(`invoices-write:${session.companyId}`, 60, 60 * 1000, {
      failClosed: false,
    });
    if (!rl.allowed) {
      return rateLimitErrorResponse(rl);
    }
    const body = (await request.json().catch(() => ({}))) as SaveInvoiceInput;

    const invoiceId = await withTransaction(async (client) => {
      try {
        return await saveInvoiceTransaction(client, session.companyId!, session.userId, {
          ...body,
          id: params.id,
        });
      } catch (err: unknown) {
        const pgErr = err as { code?: string };
        if (pgErr?.code === '23505') {
          throw new HttpError(409, `Invoice number "${body.invoice_number}" already exists.`);
        }
        throw err;
      }
    });

    return NextResponse.json({ id: invoiceId });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await requireAuth(request, {
      allowedRoles: ['owner', 'admin', 'accountant'],
    });
    const rl = await checkRateLimit(`invoices-write:${session.companyId}`, 60, 60 * 1000, {
      failClosed: false,
    });
    if (!rl.allowed) {
      return rateLimitErrorResponse(rl);
    }

    await withTransaction(async (client) => {
      const invRes = await client.query<Invoice>(
        `SELECT * FROM public.invoices WHERE id = $1 AND company_id = $2 FOR UPDATE`,
        [params.id, session.companyId]
      );
      const inv = invRes.rows[0];
      if (!inv) throw new HttpError(404, 'Invoice not found.');
      if (inv.status !== 'draft' || inv.stock_deducted) {
        throw new HttpError(400, 'Only draft invoices can be deleted. Cancel issued invoices instead.');
      }
      await client.query(`DELETE FROM public.invoices WHERE id = $1 AND company_id = $2`, [
        params.id,
        session.companyId,
      ]);
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
