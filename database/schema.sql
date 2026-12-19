-- ============================================================================
-- StockFlow â€” Migration 001: Standalone PostgreSQL Core Schema
-- Pure PostgreSQL (Zero Supabase dependencies)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================================
-- 1. CUSTOM AUTHENTICATION & SESSION TABLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    email_verified BOOLEAN NOT NULL DEFAULT false,
    is_active BOOLEAN NOT NULL DEFAULT true,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON public.users(LOWER(email));

CREATE TABLE IF NOT EXISTS public.sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    csrf_token TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    ip_address TEXT,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON public.sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON public.sessions(expires_at);

CREATE TABLE IF NOT EXISTS public.email_verification_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_verification_user_id ON public.email_verification_tokens(user_id);

CREATE TABLE IF NOT EXISTS public.password_reset_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_password_reset_user_id ON public.password_reset_tokens(user_id);

-- ============================================================================
-- 2. MULTI-TENANT COMPANIES, PROFILES & SETTINGS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    business_type TEXT NOT NULL DEFAULT 'Manufacturer & Wholesaler',
    owner_name TEXT,
    email TEXT,
    phone TEXT,
    website TEXT,
    address TEXT,
    city TEXT,
    state TEXT NOT NULL DEFAULT 'Maharashtra',
    pincode TEXT,
    logo_url TEXT,
    gst_status TEXT NOT NULL DEFAULT 'Regular (GST Registered)',
    gstin TEXT,
    pan TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'owner'
        CHECK (role IN ('owner', 'admin', 'accountant', 'inventory_manager', 'viewer')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_company_id ON public.profiles(company_id);

CREATE TABLE IF NOT EXISTS public.company_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL UNIQUE REFERENCES public.companies(id) ON DELETE CASCADE,
    company_name TEXT,
    gstin TEXT,
    phone TEXT,
    email TEXT,
    address TEXT,
    city TEXT,
    state TEXT NOT NULL DEFAULT 'Maharashtra',
    pincode TEXT,
    default_gst_rate NUMERIC(5,2) NOT NULL DEFAULT 18.00 CHECK (default_gst_rate >= 0 AND default_gst_rate <= 100),
    auto_detect_gst BOOLEAN NOT NULL DEFAULT true,
    tax_exclusive BOOLEAN NOT NULL DEFAULT true,
    round_off_total BOOLEAN NOT NULL DEFAULT true,
    invoice_prefix TEXT NOT NULL DEFAULT 'INV-2627-',
    next_invoice_number INTEGER NOT NULL DEFAULT 1 CHECK (next_invoice_number >= 1),
    default_payment_terms TEXT NOT NULL DEFAULT 'Net 30 Days',
    default_due_days INTEGER NOT NULL DEFAULT 30 CHECK (default_due_days >= 0),
    invoice_footer_notes TEXT DEFAULT 'Thank you for your business.',
    invoice_terms_conditions TEXT DEFAULT '1. Goods once sold will not be taken back without prior inspection.',
    show_logo BOOLEAN NOT NULL DEFAULT true,
    show_signature BOOLEAN NOT NULL DEFAULT true,
    default_uom TEXT NOT NULL DEFAULT 'PCS',
    default_low_stock_threshold NUMERIC(14,2) NOT NULL DEFAULT 15.00 CHECK (default_low_stock_threshold >= 0),
    default_category TEXT NOT NULL DEFAULT 'General',
    enable_stock_alerts BOOLEAN NOT NULL DEFAULT true,
    allow_negative_stock BOOLEAN NOT NULL DEFAULT false,
    accepted_payment_methods TEXT[] NOT NULL DEFAULT ARRAY['bank_transfer', 'upi', 'cheque', 'cash'],
    default_payment_method TEXT NOT NULL DEFAULT 'bank_transfer'
        CHECK (default_payment_method IN ('cash', 'bank_transfer', 'upi', 'cheque')),
    payment_instructions TEXT,
    bank_name TEXT,
    bank_account_no TEXT,
    bank_ifsc TEXT,
    upi_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- 3. INVENTORY: CATEGORIES, ITEMS & STOCK MOVEMENTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT categories_company_name_unique UNIQUE (company_id, name)
);

CREATE INDEX IF NOT EXISTS idx_categories_company_id ON public.categories(company_id);

CREATE TABLE IF NOT EXISTS public.items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    sku TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'General',
    unit_of_measure TEXT NOT NULL DEFAULT 'PCS',
    hsn_code TEXT,
    gst_rate NUMERIC(5,2) NOT NULL DEFAULT 18.00 CHECK (gst_rate >= 0 AND gst_rate <= 100),
    selling_price NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (selling_price >= 0),
    cost_price NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (cost_price >= 0),
    current_stock_qty NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    reorder_threshold NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (reorder_threshold >= 0),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT items_company_sku_unique UNIQUE (company_id, sku)
);

CREATE INDEX IF NOT EXISTS idx_items_company_id ON public.items(company_id);
CREATE INDEX IF NOT EXISTS idx_items_category_id ON public.items(category_id);
CREATE INDEX IF NOT EXISTS idx_items_company_category ON public.items(company_id, category);

-- ============================================================================
-- 4. PARTIES (CUSTOMERS & SUPPLIERS)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.parties (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('customer', 'supplier', 'both')),
    name TEXT NOT NULL,
    contact_person TEXT,
    gstin TEXT,
    phone TEXT,
    email TEXT,
    address TEXT,
    city TEXT,
    state TEXT NOT NULL DEFAULT 'Maharashtra',
    pincode TEXT,
    opening_balance NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (opening_balance >= 0),
    opening_balance_type TEXT NOT NULL DEFAULT 'receivable'
        CHECK (opening_balance_type IN ('receivable', 'payable')),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_parties_company_id ON public.parties(company_id);
CREATE INDEX IF NOT EXISTS idx_parties_company_type ON public.parties(company_id, type);

CREATE TABLE IF NOT EXISTS public.stock_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
    party_id UUID REFERENCES public.parties(id) ON DELETE SET NULL,
    type TEXT NOT NULL CHECK (type IN ('in', 'out')),
    quantity NUMERIC(14,2) NOT NULL CHECK (quantity > 0),
    unit_cost NUMERIC(14,2) CHECK (unit_cost IS NULL OR unit_cost >= 0),
    reference_type TEXT NOT NULL DEFAULT 'manual_adjustment'
        CHECK (reference_type IN ('purchase_receipt', 'manual_adjustment', 'invoice', 'invoice_cancellation', 'opening_stock')),
    reference_id UUID,
    reference_no TEXT,
    warehouse_shed TEXT DEFAULT 'Main Warehouse',
    note TEXT,
    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_company_id ON public.stock_movements(company_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_item_id ON public.stock_movements(item_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_party_id ON public.stock_movements(party_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_created_at ON public.stock_movements(created_at DESC);

-- ============================================================================
-- 5. INVOICES, INVOICE ITEMS & PAYMENTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    invoice_number TEXT NOT NULL,
    party_id UUID NOT NULL REFERENCES public.parties(id) ON DELETE RESTRICT,
    invoice_date DATE NOT NULL DEFAULT CURRENT_DATE,
    due_date DATE,
    payment_terms TEXT DEFAULT 'Net 30 Days',
    place_of_supply TEXT NOT NULL,
    is_interstate BOOLEAN NOT NULL DEFAULT false,
    subtotal NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    discount_total NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    cgst_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    sgst_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    igst_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    total_tax NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    round_off NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    grand_total NUMERIC(14,2) NOT NULL DEFAULT 0.00,
    paid_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (paid_amount >= 0),
    status TEXT NOT NULL DEFAULT 'unpaid'
        CHECK (status IN ('draft', 'unpaid', 'partial', 'paid', 'overdue', 'cancelled')),
    stock_deducted BOOLEAN NOT NULL DEFAULT false,
    notes TEXT,
    terms TEXT,
    cancelled_at TIMESTAMPTZ,
    cancel_reason TEXT,
    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT invoices_company_number_unique UNIQUE (company_id, invoice_number)
);

CREATE INDEX IF NOT EXISTS idx_invoices_company_id ON public.invoices(company_id);
CREATE INDEX IF NOT EXISTS idx_invoices_party_id ON public.invoices(party_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON public.invoices(status);
CREATE INDEX IF NOT EXISTS idx_invoices_invoice_date ON public.invoices(invoice_date DESC);

CREATE TABLE IF NOT EXISTS public.invoice_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
    item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE RESTRICT,
    item_name TEXT NOT NULL,
    hsn_code TEXT,
    unit TEXT NOT NULL DEFAULT 'PCS',
    quantity NUMERIC(14,2) NOT NULL CHECK (quantity > 0),
    rate NUMERIC(14,2) NOT NULL CHECK (rate >= 0),
    discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (discount_pct >= 0 AND discount_pct <= 100),
    discount_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (discount_amount >= 0),
    gst_rate NUMERIC(5,2) NOT NULL DEFAULT 18.00 CHECK (gst_rate >= 0 AND gst_rate <= 100),
    taxable_amount NUMERIC(14,2) NOT NULL CHECK (taxable_amount >= 0),
    cgst_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (cgst_amount >= 0),
    sgst_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (sgst_amount >= 0),
    igst_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (igst_amount >= 0),
    total_amount NUMERIC(14,2) NOT NULL CHECK (total_amount >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invoice_items_company_id ON public.invoice_items(company_id);
CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice_id ON public.invoice_items(invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_items_item_id ON public.invoice_items(item_id);

CREATE TABLE IF NOT EXISTS public.payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    transaction_number TEXT NOT NULL,
    payment_type TEXT NOT NULL DEFAULT 'received' CHECK (payment_type IN ('received', 'paid')),
    invoice_id UUID REFERENCES public.invoices(id) ON DELETE RESTRICT,
    party_id UUID NOT NULL REFERENCES public.parties(id) ON DELETE RESTRICT,
    payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
    amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
    payment_mode TEXT NOT NULL CHECK (payment_mode IN ('cash', 'bank_transfer', 'upi', 'cheque')),
    status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'pending', 'failed', 'reversed')),
    reference_no TEXT,
    notes TEXT,
    reversed_at TIMESTAMPTZ,
    reversal_reason TEXT,
    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT payments_company_txn_unique UNIQUE (company_id, transaction_number)
);

CREATE INDEX IF NOT EXISTS idx_payments_company_id ON public.payments(company_id);
CREATE INDEX IF NOT EXISTS idx_payments_invoice_id ON public.payments(invoice_id);
CREATE INDEX IF NOT EXISTS idx_payments_party_id ON public.payments(party_id);
CREATE INDEX IF NOT EXISTS idx_payments_payment_date ON public.payments(payment_date DESC);

-- ============================================================================
-- 6. NOTIFICATIONS & FILE STORAGE METADATA
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
    type TEXT NOT NULL DEFAULT 'system'
        CHECK (type IN ('low_stock', 'overdue_invoice', 'payment', 'system')),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    entity_type TEXT,
    entity_id UUID,
    is_read BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_company_id ON public.notifications(company_id);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON public.notifications(company_id, is_read) WHERE is_read = false;

CREATE TABLE IF NOT EXISTS public.uploaded_files (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    storage_key TEXT NOT NULL UNIQUE,
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_uploaded_files_company_id ON public.uploaded_files(company_id);
-- ============================================================================
-- StockFlow â€” Migration 002: Triggers & Integrity Functions
-- Pure PostgreSQL (Run immediately after 001_initial_schema.sql)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'users',
        'companies',
        'profiles',
        'company_settings',
        'items',
        'parties',
        'invoices',
        'payments'
    ]
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I', tbl, tbl);
        EXECUTE format(
            'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()',
            tbl,
            tbl
        );
    END LOOP;
END $$;

-- Automatically recalculate invoice paid_amount & status from completed received payments
CREATE OR REPLACE FUNCTION public.update_invoice_payment_status()
RETURNS TRIGGER AS $$
DECLARE
    v_invoice_id UUID;
    v_total_paid NUMERIC(14,2);
    v_grand_total NUMERIC(14,2);
    v_current_status TEXT;
BEGIN
    v_invoice_id := COALESCE(NEW.invoice_id, OLD.invoice_id);
    IF v_invoice_id IS NULL THEN
        RETURN COALESCE(NEW, OLD);
    END IF;

    SELECT grand_total, status INTO v_grand_total, v_current_status
    FROM public.invoices
    WHERE id = v_invoice_id
    FOR UPDATE;

    IF NOT FOUND OR v_current_status IN ('draft', 'cancelled') THEN
        RETURN COALESCE(NEW, OLD);
    END IF;

    SELECT COALESCE(SUM(amount), 0) INTO v_total_paid
    FROM public.payments
    WHERE invoice_id = v_invoice_id
      AND payment_type = 'received'
      AND status = 'completed';

    UPDATE public.invoices
    SET paid_amount = v_total_paid,
        status = CASE
            WHEN v_total_paid >= v_grand_total THEN 'paid'
            WHEN v_total_paid > 0 THEN 'partial'
            WHEN due_date IS NOT NULL AND due_date < CURRENT_DATE THEN 'overdue'
            ELSE 'unpaid'
        END,
        updated_at = now()
    WHERE id = v_invoice_id;

    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_update_invoice_payment ON public.payments;
CREATE TRIGGER trg_update_invoice_payment
AFTER INSERT OR UPDATE OR DELETE ON public.payments
FOR EACH ROW
EXECUTE FUNCTION public.update_invoice_payment_status();

-- Atomic stock synchronization with row-level locking & negative-stock protection
CREATE OR REPLACE FUNCTION public.apply_stock_movement()
RETURNS TRIGGER AS $$
DECLARE
    v_current_qty NUMERIC(14,2);
    v_allow_negative BOOLEAN := false;
    v_item_name TEXT;
    v_item_company_id UUID;
BEGIN
    SELECT current_stock_qty, name, company_id
    INTO v_current_qty, v_item_name, v_item_company_id
    FROM public.items
    WHERE id = NEW.item_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Item % not found', NEW.item_id;
    END IF;

    IF v_item_company_id <> NEW.company_id THEN
        RAISE EXCEPTION 'Cross-company stock movement rejected';
    END IF;

    SELECT COALESCE(cs.allow_negative_stock, false) INTO v_allow_negative
    FROM public.company_settings cs
    WHERE cs.company_id = NEW.company_id
    LIMIT 1;

    IF NEW.type = 'in' THEN
        UPDATE public.items
        SET current_stock_qty = current_stock_qty + NEW.quantity,
            cost_price = CASE
                WHEN NEW.unit_cost IS NOT NULL AND NEW.unit_cost >= 0 THEN NEW.unit_cost
                ELSE cost_price
            END,
            updated_at = now()
        WHERE id = NEW.item_id;
    ELSIF NEW.type = 'out' THEN
        IF NOT v_allow_negative AND (v_current_qty - NEW.quantity) < 0 THEN
            RAISE EXCEPTION 'Insufficient stock for "%": available %, requested %', v_item_name, v_current_qty, NEW.quantity;
        END IF;

        UPDATE public.items
        SET current_stock_qty = current_stock_qty - NEW.quantity,
            updated_at = now()
        WHERE id = NEW.item_id;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_apply_stock_movement ON public.stock_movements;
CREATE TRIGGER trg_apply_stock_movement
AFTER INSERT ON public.stock_movements
FOR EACH ROW
EXECUTE FUNCTION public.apply_stock_movement();
-- ============================================================================
-- StockFlow â€” Migration 003: Team Invitations & Pagination Indexes
-- Pure PostgreSQL (Run after 002_functions_and_triggers.sql)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.team_invitations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'viewer'
        CHECK (role IN ('admin', 'accountant', 'inventory_manager', 'viewer')),
    token_hash TEXT NOT NULL UNIQUE,
    invited_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    accepted_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_team_invitations_company_id ON public.team_invitations(company_id);
CREATE INDEX IF NOT EXISTS idx_team_invitations_email ON public.team_invitations(LOWER(email));

-- Composite indexes for server-side pagination, filtering, and sorting
CREATE INDEX IF NOT EXISTS idx_items_company_active_created
    ON public.items(company_id, is_active, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_parties_company_active_name
    ON public.parties(company_id, is_active, name ASC);
CREATE INDEX IF NOT EXISTS idx_invoices_company_status_date
    ON public.invoices(company_id, status, invoice_date DESC);
CREATE INDEX IF NOT EXISTS idx_payments_company_status_date
    ON public.payments(company_id, status, payment_date DESC);
CREATE INDEX IF NOT EXISTS idx_stock_movements_company_type_created
    ON public.stock_movements(company_id, type, created_at DESC);

-- ============================================================================
-- Migration 004: Shared PostgreSQL Rate Limiting Store
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.rate_limits (
    rate_key TEXT NOT NULL,
    window_start TIMESTAMPTZ NOT NULL,
    hit_count INTEGER NOT NULL DEFAULT 1 CHECK (hit_count >= 1),
    expires_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (rate_key, window_start)
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_expires_at
    ON public.rate_limits(expires_at);
