import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { handleApiError, HttpError, requireAuth } from '@/lib/server/auth';
import { isValidGSTIN, isValidPhone, isValidPincode } from '@/lib/validation';
import { Party } from '@/types/database';

export const dynamic = 'force-dynamic';

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await requireAuth(request, {
      allowedRoles: ['owner', 'admin', 'accountant'],
    });
    const body = await request.json().catch(() => ({}));

    const type = String(body.type || 'customer');
    const name = String(body.name || '').trim();
    const contactPerson = body.contact_person ? String(body.contact_person).trim() : null;
    const gstin = body.gstin ? String(body.gstin).trim().toUpperCase() : null;
    const phone = body.phone ? String(body.phone).trim() : null;
    const email = body.email ? String(body.email).trim() : null;
    const address = body.address ? String(body.address).trim() : null;
    const city = body.city ? String(body.city).trim() : null;
    const state = String(body.state || 'Maharashtra').trim() || 'Maharashtra';
    const pincode = body.pincode ? String(body.pincode).trim() : null;
    const openingBalance = Number(body.opening_balance ?? 0);
    const openingBalanceType =
      body.opening_balance_type === 'payable' ||
      (type === 'supplier' && !body.opening_balance_type)
        ? 'payable'
        : 'receivable';
    const isActive = body.is_active ?? true;

    if (!name) throw new HttpError(400, 'Party name is required.');
    if (!['customer', 'supplier', 'both'].includes(type)) {
      throw new HttpError(400, 'Invalid party type.');
    }
    if (gstin && !isValidGSTIN(gstin)) throw new HttpError(400, 'Invalid GSTIN format.');
    if (phone && !isValidPhone(phone)) throw new HttpError(400, 'Invalid phone number.');
    if (pincode && !isValidPincode(pincode)) throw new HttpError(400, 'Invalid PIN code.');
    if (!Number.isFinite(openingBalance) || openingBalance < 0) {
      throw new HttpError(400, 'Opening balance cannot be negative.');
    }

    const res = await query<Party>(
      `UPDATE public.parties
       SET type = $1, name = $2, contact_person = $3, gstin = $4, phone = $5, email = $6,
           address = $7, city = $8, state = $9, pincode = $10,
           opening_balance = $11, opening_balance_type = $12, is_active = $13
       WHERE id = $14 AND company_id = $15
       RETURNING *`,
      [
        type,
        name,
        contactPerson,
        gstin,
        phone,
        email,
        address,
        city,
        state,
        pincode,
        openingBalance,
        openingBalanceType,
        Boolean(isActive),
        params.id,
        session.companyId,
      ]
    );

    if (res.rowCount === 0) {
      throw new HttpError(404, 'Party not found.');
    }

    return NextResponse.json({ party: res.rows[0] });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await requireAuth(request, {
      allowedRoles: ['owner', 'admin', 'accountant'],
    });

    const res = await query(
      `DELETE FROM public.parties WHERE id = $1 AND company_id = $2 RETURNING id`,
      [params.id, session.companyId]
    );
    if (res.rowCount === 0) {
      throw new HttpError(404, 'Party not found.');
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
