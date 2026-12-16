-- ============================================================================
-- StockFlow — Migration 003: Team Invitations & Pagination Indexes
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
