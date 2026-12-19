import { NextResponse } from 'next/server';
import { query, withTransaction } from '@/lib/server/db';
import { handleApiError, HttpError, requireAuth } from '@/lib/server/auth';
import { formatLocalDate, getTodayIso } from '@/lib/server/accounting';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/server/rate-limit';
import { round2 } from '@/lib/gst';
import { Invoice, Payment } from '@/types/database';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, { skipCsrf: true });
    const url = new URL(request.url);
    const q = (url.searchParams.get('q') || '').trim();
    const typeFilter = url.searchParams.get('type') || 'all';
    const modeFilter = url.searchParams.get('mode') || 'all';
    const statusFilter = url.searchParams.get('status') || 'all';
    const dateFilter = url.searchParams.get('dateFilter') || 'all';
    const pageParam = url.searchParams.get('page');
    const pageSizeParam = url.searchParams.get('pageSize');

    const params: unknown[] = [session.companyId];
    const whereParts: string[] = ['pay.company_id = $1'];

    if (q) {
      params.push(`%${q}%`);
      whereParts.push(
        `(pay.transaction_number ILIKE $${params.length} OR COALESCE(p.name, '') ILIKE $${params.length} OR COALESCE(pay.reference_no, '') ILIKE $${params.length} OR COALESCE(inv.invoice_number, '') ILIKE $${params.length})`
      );
    }
    if (typeFilter === 'received' || typeFilter === 'paid') {
      params.push(typeFilter);
      whereParts.push(`pay.payment_type = $${params.length}`);
    }
    if (['cash', 'bank_transfer', 'upi', 'cheque'].includes(modeFilter)) {
      params.push(modeFilter);
      whereParts.push(`pay.payment_mode = $${params.length}`);
    }
    if (['completed', 'pending', 'failed', 'reversed'].includes(statusFilter)) {
      params.push(statusFilter);
      whereParts.push(`pay.status = $${params.length}`);
    }
    const todayStr = getTodayIso();
    if (dateFilter === '7d') {
      const d = new Date();
      d.setDate(d.getDate() - 7);
      params.push(formatLocalDate(d));
      whereParts.push(`pay.payment_date >= $${params.length}`);
    } else if (dateFilter === '30d') {
      const d = new Date();
      d.setDate(d.getDate() - 30);
      params.push(formatLocalDate(d));
      whereParts.push(`pay.payment_date >= $${params.length}`);
    } else if (dateFilter === 'month') {
      params.push(`${todayStr.slice(0, 7)}-01`);
      whereParts.push(`pay.payment_date >= $${params.length}`);
    }

    const whereSql = whereParts.join(' AND ');

    const [summaryRes, countRes] = await Promise.all([
      query<{
        total_received: number;
        received_count: string;
        total_paid: number;
        paid_count: string;
        bank_transfer_total: number;
        upi_total: number;
        cheque_total: number;
        cash_total: number;
      }>(
        `SELECT
           COALESCE(SUM(CASE WHEN status = 'completed' AND payment_type = 'received' THEN amount ELSE 0 END), 0) AS total_received,
           COUNT(*) FILTER (WHERE status = 'completed' AND payment_type = 'received')::text AS received_count,
           COALESCE(SUM(CASE WHEN status = 'completed' AND payment_type = 'paid' THEN amount ELSE 0 END), 0) AS total_paid,
           COUNT(*) FILTER (WHERE status = 'completed' AND payment_type = 'paid')::text AS paid_count,
           COALESCE(SUM(CASE WHEN status = 'completed' AND payment_mode = 'bank_transfer' THEN amount ELSE 0 END), 0) AS bank_transfer_total,
           COALESCE(SUM(CASE WHEN status = 'completed' AND payment_mode = 'upi' THEN amount ELSE 0 END), 0) AS upi_total,
           COALESCE(SUM(CASE WHEN status = 'completed' AND payment_mode = 'cheque' THEN amount ELSE 0 END), 0) AS cheque_total,
           COALESCE(SUM(CASE WHEN status = 'completed' AND payment_mode = 'cash' THEN amount ELSE 0 END), 0) AS cash_total
         FROM public.payments
         WHERE company_id = $1`,
        [session.companyId]
      ),
      query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt
         FROM public.payments pay
         LEFT JOIN public.parties p ON p.id = pay.party_id
         LEFT JOIN public.invoices inv ON inv.id = pay.invoice_id
         WHERE ${whereSql}`,
        params
      ),
    ]);

    const total = Number(countRes.rows[0]?.cnt || 0);
    const sr = summaryRes.rows[0];
    const summary = {
      totalReceived: round2(Number(sr?.total_received || 0)),
      receivedCount: Number(sr?.received_count || 0),
      totalPaid: round2(Number(sr?.total_paid || 0)),
      paidCount: Number(sr?.paid_count || 0),
      methodTotals: {
        bank_transfer: round2(Number(sr?.bank_transfer_total || 0)),
        upi: round2(Number(sr?.upi_total || 0)),
        cheque: round2(Number(sr?.cheque_total || 0)),
        cash: round2(Number(sr?.cash_total || 0)),
      },
    };

    const baseSelect = `
      SELECT pay.*,
             row_to_json(p.*) AS party,
             row_to_json(inv.*) AS invoice
      FROM public.payments pay
      LEFT JOIN public.parties p ON p.id = pay.party_id
      LEFT JOIN public.invoices inv ON inv.id = pay.invoice_id
      WHERE ${whereSql}
      ORDER BY pay.payment_date DESC, pay.created_at DESC, pay.id ASC
    `;

    if (!pageParam) {
      const res = await query<Payment>(baseSelect, params);
      return NextResponse.json({ payments: res.rows, total, summary });
    }

    const pageSize = Math.min(100, Math.max(1, Number(pageSizeParam || 8) || 8));
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const parsedPage = Math.floor(Number(pageParam) || 1);
    const page = Math.min(totalPages, Math.max(1, parsedPage));
    const offset = (page - 1) * pageSize;

    const pagedRes = await query<Payment>(
      `${baseSelect} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, offset]
    );

    return NextResponse.json({
      payments: pagedRes.rows,
      total,
      page,
      pageSize,
      totalPages,
      summary,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, {
      allowedRoles: ['owner', 'admin', 'accountant'],
    });
    const rl = await checkRateLimit(`payments-write:${session.companyId}`, 60, 60 * 1000, {
      failClosed: false,
    });
    if (!rl.allowed) {
      return rateLimitErrorResponse(rl);
    }
    const body = await request.json().catch(() => ({}));

    const paymentType = String(body.payment_type || 'received');
    const partyId = String(body.party_id || '');
    const invoiceId = body.invoice_id ? String(body.invoice_id) : null;
    const paymentDate = body.payment_date ? String(body.payment_date) : getTodayIso();
    const amount = Number(body.amount ?? 0);
    const paymentMode = String(body.payment_mode || 'bank_transfer');
    const status = String(body.status || 'completed');
    const referenceNo = body.reference_no ? String(body.reference_no).trim() : null;
    const notes = body.notes ? String(body.notes).trim() : null;

    if (!['received', 'paid'].includes(paymentType)) {
      throw new HttpError(400, 'Invalid payment type.');
    }
    if (!['cash', 'bank_transfer', 'upi', 'cheque'].includes(paymentMode)) {
      throw new HttpError(400, 'Invalid payment mode.');
    }
    if (!['completed', 'pending', 'failed'].includes(status)) {
      throw new HttpError(400, 'Invalid initial payment status.');
    }
    if (!partyId) {
      throw new HttpError(400, 'Party is required.');
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new HttpError(400, 'Payment amount must be greater than zero.');
    }

    const payment = await withTransaction(async (client) => {
      const partyRes = await client.query(
        `SELECT id FROM public.parties WHERE id = $1 AND company_id = $2 LIMIT 1`,
        [partyId, session.companyId]
      );
      if (partyRes.rowCount === 0) {
        throw new HttpError(404, 'Party not found.');
      }

      if (referenceNo && status !== 'failed') {
        const dupRes = await client.query(
          `SELECT id FROM public.payments
           WHERE company_id = $1
             AND party_id = $2
             AND LOWER(TRIM(reference_no)) = LOWER($3)
             AND status NOT IN ('reversed', 'failed')
           LIMIT 1`,
          [session.companyId, partyId, referenceNo]
        );
        if (dupRes.rowCount && dupRes.rowCount > 0) {
          throw new HttpError(
            409,
            `Duplicate transaction reference "${referenceNo}" already recorded for this party.`
          );
        }
      }

      if (invoiceId) {
        if (paymentType !== 'received') {
          throw new HttpError(400, 'Sales invoices can only be linked to received customer payments.');
        }
        const invRes = await client.query<Invoice>(
          `SELECT * FROM public.invoices WHERE id = $1 AND company_id = $2 FOR UPDATE`,
          [invoiceId, session.companyId]
        );
        const inv = invRes.rows[0];
        if (!inv) throw new HttpError(404, 'Linked invoice not found.');
        if (inv.party_id !== partyId) {
          throw new HttpError(400, 'Linked invoice belongs to a different party.');
        }
        if (['draft', 'cancelled'].includes(inv.status)) {
          throw new HttpError(400, `Cannot record payment against a ${inv.status} invoice.`);
        }

        const remaining = round2(inv.grand_total - inv.paid_amount);
        if (status === 'completed' && amount > remaining) {
          throw new HttpError(
            400,
            `Payment amount (₹${amount}) exceeds remaining invoice balance (₹${remaining}).`
          );
        }
      }

      // Serialize per-company TXN sequence generation so concurrent payments never collide
      await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
        `payments_txn:${session.companyId}`,
      ]);

      const year = new Date().getFullYear();
      const seqRes = await client.query<{ max_seq: string | null }>(
        `SELECT COALESCE(
            MAX(NULLIF(substring(transaction_number from $2), '')::bigint),
            0
         )::text AS max_seq
         FROM public.payments
         WHERE company_id = $1`,
        [session.companyId, `^TXN-${year}-([0-9]+)$`]
      );
      let seq = Number(seqRes.rows[0]?.max_seq || 0) + 1;
      let txnNumber = `TXN-${year}-${String(seq).padStart(4, '0')}`;

      while (true) {
        const existsRes = await client.query(
          `SELECT 1 FROM public.payments WHERE company_id = $1 AND transaction_number = $2 LIMIT 1`,
          [session.companyId, txnNumber]
        );
        if (existsRes.rowCount === 0) break;
        seq += 1;
        txnNumber = `TXN-${year}-${String(seq).padStart(4, '0')}`;
      }

      const ins = await client.query<Payment>(
        `INSERT INTO public.payments (
            company_id, transaction_number, payment_type, party_id, invoice_id,
            payment_date, amount, payment_mode, status, reference_no, notes, created_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING *`,
        [
          session.companyId,
          txnNumber,
          paymentType,
          partyId,
          invoiceId,
          paymentDate,
          amount,
          paymentMode,
          status,
          referenceNo,
          notes,
          session.userId,
        ]
      );

      return ins.rows[0];
    });

    return NextResponse.json({ payment }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
