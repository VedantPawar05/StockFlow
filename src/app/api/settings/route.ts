import { NextResponse } from 'next/server';
import { query, withTransaction } from '@/lib/server/db';
import { handleApiError, HttpError, requireAuth } from '@/lib/server/auth';
import {
  isValidGSTIN,
  isValidIFSC,
  isValidPAN,
  isValidPhone,
  isValidPincode,
} from '@/lib/validation';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, { skipCsrf: true });
    const [compRes, setRes] = await Promise.all([
      query(`SELECT * FROM public.companies WHERE id = $1 LIMIT 1`, [session.companyId]),
      query(`SELECT * FROM public.company_settings WHERE company_id = $1 LIMIT 1`, [
        session.companyId,
      ]),
    ]);
    return NextResponse.json({
      company: compRes.rows[0] || null,
      settings: setRes.rows[0] || null,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(request: Request) {
  try {
    const session = await requireAuth(request, { allowedRoles: ['owner', 'admin'] });
    const body = await request.json().catch(() => ({}));
    const companyUpdates = body.companyUpdates || {};
    const settingsUpdates = body.settingsUpdates || {};
    const profileUpdates = body.profileUpdates || {};

    if (companyUpdates.name !== undefined && !String(companyUpdates.name).trim()) {
      throw new HttpError(400, 'Company name is required.');
    }
    if (companyUpdates.phone && !isValidPhone(String(companyUpdates.phone))) {
      throw new HttpError(400, 'Company phone number must be 10–15 digits.');
    }
    if (companyUpdates.pincode && !isValidPincode(String(companyUpdates.pincode))) {
      throw new HttpError(400, 'PIN code must be a valid 6-digit Indian postal code.');
    }
    if (companyUpdates.gstin && !isValidGSTIN(String(companyUpdates.gstin))) {
      throw new HttpError(400, 'Invalid 15-character GSTIN format.');
    }
    if (companyUpdates.pan && !isValidPAN(String(companyUpdates.pan))) {
      throw new HttpError(400, 'Invalid 10-character PAN format.');
    }
    if (settingsUpdates.bank_ifsc && !isValidIFSC(String(settingsUpdates.bank_ifsc))) {
      throw new HttpError(400, 'Invalid 11-character IFSC code format.');
    }

    await withTransaction(async (client) => {
      const compRes = await client.query(`SELECT * FROM public.companies WHERE id = $1 FOR UPDATE`, [
        session.companyId,
      ]);
      const currComp = compRes.rows[0];
      if (!currComp) throw new HttpError(404, 'Company not found.');

      const setRes = await client.query(
        `SELECT * FROM public.company_settings WHERE company_id = $1 FOR UPDATE`,
        [session.companyId]
      );
      const currSet = setRes.rows[0] || {};

      const nextName =
        companyUpdates.name !== undefined ? String(companyUpdates.name).trim() : currComp.name;
      const nextState =
        companyUpdates.state !== undefined ? String(companyUpdates.state).trim() : currComp.state;
      const nextGstin =
        companyUpdates.gstin !== undefined
          ? companyUpdates.gstin
            ? String(companyUpdates.gstin).trim().toUpperCase()
            : null
          : currComp.gstin;
      const nextPhone =
        companyUpdates.phone !== undefined ? companyUpdates.phone || null : currComp.phone;
      const nextEmail =
        companyUpdates.email !== undefined ? companyUpdates.email || null : currComp.email;
      const nextAddress =
        companyUpdates.address !== undefined ? companyUpdates.address || null : currComp.address;
      const nextCity =
        companyUpdates.city !== undefined ? companyUpdates.city || null : currComp.city;
      const nextPincode =
        companyUpdates.pincode !== undefined ? companyUpdates.pincode || null : currComp.pincode;

      await client.query(
        `UPDATE public.companies
         SET name = $1, business_type = $2, owner_name = $3, email = $4, phone = $5,
             website = $6, address = $7, city = $8, state = $9, pincode = $10,
             logo_url = $11, gst_status = $12, gstin = $13, pan = $14
         WHERE id = $15`,
        [
          nextName,
          companyUpdates.business_type ?? currComp.business_type,
          companyUpdates.owner_name !== undefined ? companyUpdates.owner_name || null : currComp.owner_name,
          nextEmail,
          nextPhone,
          companyUpdates.website !== undefined ? companyUpdates.website || null : currComp.website,
          nextAddress,
          nextCity,
          nextState,
          nextPincode,
          companyUpdates.logo_url !== undefined ? companyUpdates.logo_url : currComp.logo_url,
          companyUpdates.gst_status ?? currComp.gst_status,
          nextGstin,
          companyUpdates.pan !== undefined
            ? companyUpdates.pan
              ? String(companyUpdates.pan).trim().toUpperCase()
              : null
            : currComp.pan,
          session.companyId,
        ]
      );

      await client.query(
        `INSERT INTO public.company_settings (
            company_id, company_name, state, gstin, phone, email, address, city, pincode,
            default_gst_rate, auto_detect_gst, tax_exclusive, round_off_total,
            invoice_prefix, next_invoice_number, default_payment_terms, default_due_days,
            invoice_footer_notes, invoice_terms_conditions, show_logo, show_signature,
            default_uom, default_low_stock_threshold, default_category, enable_stock_alerts, allow_negative_stock,
            accepted_payment_methods, default_payment_method, payment_instructions,
            bank_name, bank_account_no, bank_ifsc, upi_id
         )
         VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9,
            $10, $11, $12, $13,
            $14, $15, $16, $17,
            $18, $19, $20, $21,
            $22, $23, $24, $25, $26,
            $27, $28, $29,
            $30, $31, $32, $33
         )
         ON CONFLICT (company_id) DO UPDATE SET
            company_name = EXCLUDED.company_name,
            state = EXCLUDED.state,
            gstin = EXCLUDED.gstin,
            phone = EXCLUDED.phone,
            email = EXCLUDED.email,
            address = EXCLUDED.address,
            city = EXCLUDED.city,
            pincode = EXCLUDED.pincode,
            default_gst_rate = EXCLUDED.default_gst_rate,
            auto_detect_gst = EXCLUDED.auto_detect_gst,
            tax_exclusive = EXCLUDED.tax_exclusive,
            round_off_total = EXCLUDED.round_off_total,
            invoice_prefix = EXCLUDED.invoice_prefix,
            next_invoice_number = EXCLUDED.next_invoice_number,
            default_payment_terms = EXCLUDED.default_payment_terms,
            default_due_days = EXCLUDED.default_due_days,
            invoice_footer_notes = EXCLUDED.invoice_footer_notes,
            invoice_terms_conditions = EXCLUDED.invoice_terms_conditions,
            show_logo = EXCLUDED.show_logo,
            show_signature = EXCLUDED.show_signature,
            default_uom = EXCLUDED.default_uom,
            default_low_stock_threshold = EXCLUDED.default_low_stock_threshold,
            default_category = EXCLUDED.default_category,
            enable_stock_alerts = EXCLUDED.enable_stock_alerts,
            allow_negative_stock = EXCLUDED.allow_negative_stock,
            accepted_payment_methods = EXCLUDED.accepted_payment_methods,
            default_payment_method = EXCLUDED.default_payment_method,
            payment_instructions = EXCLUDED.payment_instructions,
            bank_name = EXCLUDED.bank_name,
            bank_account_no = EXCLUDED.bank_account_no,
            bank_ifsc = EXCLUDED.bank_ifsc,
            upi_id = EXCLUDED.upi_id`,
        [
          session.companyId,
          nextName,
          nextState,
          nextGstin,
          nextPhone,
          nextEmail,
          nextAddress,
          nextCity,
          nextPincode,
          Number(settingsUpdates.default_gst_rate ?? currSet.default_gst_rate ?? 18),
          settingsUpdates.auto_detect_gst ?? currSet.auto_detect_gst ?? true,
          settingsUpdates.tax_exclusive ?? currSet.tax_exclusive ?? true,
          settingsUpdates.round_off_total ?? currSet.round_off_total ?? true,
          settingsUpdates.invoice_prefix ?? currSet.invoice_prefix ?? 'INV-2627-',
          Math.max(1, Number(settingsUpdates.next_invoice_number ?? currSet.next_invoice_number ?? 1)),
          settingsUpdates.default_payment_terms ?? currSet.default_payment_terms ?? 'Net 30 Days',
          Math.max(0, Number(settingsUpdates.default_due_days ?? currSet.default_due_days ?? 30)),
          settingsUpdates.invoice_footer_notes ?? currSet.invoice_footer_notes ?? '',
          settingsUpdates.invoice_terms_conditions ?? currSet.invoice_terms_conditions ?? '',
          settingsUpdates.show_logo ?? currSet.show_logo ?? true,
          settingsUpdates.show_signature ?? currSet.show_signature ?? true,
          settingsUpdates.default_uom ?? currSet.default_uom ?? 'PCS',
          Math.max(0, Number(settingsUpdates.default_low_stock_threshold ?? currSet.default_low_stock_threshold ?? 15)),
          settingsUpdates.default_category ?? currSet.default_category ?? 'General',
          settingsUpdates.enable_stock_alerts ?? currSet.enable_stock_alerts ?? true,
          settingsUpdates.allow_negative_stock ?? currSet.allow_negative_stock ?? false,
          settingsUpdates.accepted_payment_methods ??
            currSet.accepted_payment_methods ?? ['bank_transfer', 'upi', 'cheque', 'cash'],
          settingsUpdates.default_payment_method ?? currSet.default_payment_method ?? 'bank_transfer',
          settingsUpdates.payment_instructions ?? currSet.payment_instructions ?? '',
          settingsUpdates.bank_name ?? currSet.bank_name ?? '',
          settingsUpdates.bank_account_no ?? currSet.bank_account_no ?? '',
          settingsUpdates.bank_ifsc !== undefined
            ? String(settingsUpdates.bank_ifsc).trim().toUpperCase()
            : currSet.bank_ifsc ?? '',
          settingsUpdates.upi_id !== undefined
            ? String(settingsUpdates.upi_id).trim()
            : currSet.upi_id ?? '',
        ]
      );

      if (profileUpdates.full_name && String(profileUpdates.full_name).trim()) {
        const cleanFullName = String(profileUpdates.full_name).trim();
        await client.query(`UPDATE public.profiles SET full_name = $1 WHERE id = $2`, [
          cleanFullName,
          session.userId,
        ]);
        await client.query(`UPDATE public.users SET full_name = $1 WHERE id = $2`, [
          cleanFullName,
          session.userId,
        ]);
      }
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
