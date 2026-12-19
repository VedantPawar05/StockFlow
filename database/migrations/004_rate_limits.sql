-- ============================================================================
-- StockFlow — Migration 004: Shared PostgreSQL Rate Limiting Store
-- Pure PostgreSQL (Run after 003_team_invitations_and_indexes.sql)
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
