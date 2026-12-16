import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { handleApiError, HttpError, requireAuth } from '@/lib/server/auth';
import { buildPartyLedger } from '@/lib/server/accounting';
import { Invoice, Party, Payment, StockMovement } from '@/types/database';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await requireAuth(request, { skipCsrf: true });

    const [partyRes, invRes, payRes, movRes] = await Promise.all([
      query<Party>(`SELECT * FROM public.parties WHERE id = $1 AND company_id = $2 LIMIT 1`, [
        params.id,
        session.companyId,
      ]),
      query<Invoice>(
        `SELECT * FROM public.invoices
         WHERE party_id = $1 AND company_id = $2 AND status NOT IN ('draft', 'cancelled')`,
        [params.id, session.companyId]
      ),
      query<Payment>(
        `SELECT * FROM public.payments
         WHERE party_id = $1 AND company_id = $2 AND status = 'completed'`,
        [params.id, session.companyId]
      ),
      query<StockMovement>(
        `SELECT sm.*, row_to_json(i.*) AS item
         FROM public.stock_movements sm
         LEFT JOIN public.items i ON i.id = sm.item_id
         WHERE sm.party_id = $1 AND sm.company_id = $2
           AND sm.type = 'in' AND sm.reference_type = 'purchase_receipt'`,
        [params.id, session.companyId]
      ),
    ]);

    const party = partyRes.rows[0];
    if (!party) {
      throw new HttpError(404, 'Party not found.');
    }

    const ledger = buildPartyLedger(party, invRes.rows, payRes.rows, movRes.rows);
    return NextResponse.json(ledger);
  } catch (err) {
    return handleApiError(err);
  }
}
