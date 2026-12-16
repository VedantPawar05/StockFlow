-- ============================================================================
-- StockFlow — Migration 002: Triggers & Integrity Functions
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
