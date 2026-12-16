import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { handleApiError, requireAuth } from '@/lib/server/auth';
import { Category, Company, CompanySettings, PaymentMode, UserProfile } from '@/types/database';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, { requireCompany: false, skipCsrf: true });

    if (!session.companyId) {
      return NextResponse.json({
        userId: session.userId,
        userEmail: session.email,
        emailVerified: session.emailVerified,
        isActive: session.isActive,
        csrfToken: session.csrfToken,
        profile: null,
        company: null,
        settings: null,
        categories: [],
        needsOnboarding: true,
      });
    }

    const [profRes, compRes, setRes, catRes] = await Promise.all([
      query<UserProfile>(`SELECT * FROM public.profiles WHERE id = $1 LIMIT 1`, [session.userId]),
      query<Company>(`SELECT * FROM public.companies WHERE id = $1 LIMIT 1`, [session.companyId]),
      query<CompanySettings>(`SELECT * FROM public.company_settings WHERE company_id = $1 LIMIT 1`, [
        session.companyId,
      ]),
      query<Category>(`SELECT * FROM public.categories WHERE company_id = $1 ORDER BY name ASC`, [
        session.companyId,
      ]),
    ]);

    const profile = profRes.rows[0] || null;
    const company = compRes.rows[0] || null;
    const rawSettings = (setRes.rows[0] || {}) as Partial<CompanySettings>;

    if (!company) {
      return NextResponse.json({
        userId: session.userId,
        userEmail: session.email,
        emailVerified: session.emailVerified,
        isActive: session.isActive,
        csrfToken: session.csrfToken,
        profile: null,
        company: null,
        settings: null,
        categories: [],
        needsOnboarding: true,
      });
    }

    const mergedSettings: CompanySettings = {
      id: rawSettings.id || '',
      company_id: company.id,
      company_name: company.name,
      gstin: company.gstin,
      phone: company.phone,
      email: company.email,
      address: company.address,
      city: company.city,
      state: company.state,
      pincode: company.pincode,
      logo_url: company.logo_url,
      default_gst_rate: Number(rawSettings.default_gst_rate ?? 18),
      auto_detect_gst: rawSettings.auto_detect_gst ?? true,
      tax_exclusive: rawSettings.tax_exclusive ?? true,
      round_off_total: rawSettings.round_off_total ?? true,
      invoice_prefix: rawSettings.invoice_prefix || 'INV-2627-',
      next_invoice_number: Number(rawSettings.next_invoice_number ?? 1),
      default_payment_terms: rawSettings.default_payment_terms || 'Net 30 Days',
      default_due_days: Number(rawSettings.default_due_days ?? 30),
      invoice_footer_notes: rawSettings.invoice_footer_notes || '',
      invoice_terms_conditions: rawSettings.invoice_terms_conditions || '',
      show_logo: rawSettings.show_logo ?? true,
      show_signature: rawSettings.show_signature ?? true,
      default_uom: rawSettings.default_uom || 'PCS',
      default_low_stock_threshold: Number(rawSettings.default_low_stock_threshold ?? 15),
      default_category: rawSettings.default_category || 'General',
      enable_stock_alerts: rawSettings.enable_stock_alerts ?? true,
      allow_negative_stock: rawSettings.allow_negative_stock ?? false,
      accepted_payment_methods: rawSettings.accepted_payment_methods || [
        'bank_transfer',
        'upi',
        'cheque',
        'cash',
      ],
      default_payment_method: (rawSettings.default_payment_method || 'bank_transfer') as PaymentMode,
      payment_instructions: rawSettings.payment_instructions || '',
      bank_name: rawSettings.bank_name || '',
      bank_account_no: rawSettings.bank_account_no || '',
      bank_ifsc: rawSettings.bank_ifsc || '',
      upi_id: rawSettings.upi_id || '',
      updated_at: rawSettings.updated_at,
    };

    return NextResponse.json({
      userId: session.userId,
      userEmail: session.email,
      emailVerified: session.emailVerified,
      isActive: session.isActive,
      csrfToken: session.csrfToken,
      profile,
      company,
      settings: mergedSettings,
      categories: catRes.rows,
      needsOnboarding: false,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
