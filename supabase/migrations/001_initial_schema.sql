-- Stock & Billing Webapp — Phase 1 MVP Schema
-- Designed with normalized tables, single-tenant RLS, and nullable business_id columns for Phase 3 multi-tenancy.

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Company Settings (Single-business profile for GST calculation)
CREATE TABLE IF NOT EXISTS company_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id UUID NULL,
    company_name TEXT NOT NULL,
    gstin TEXT,
    phone TEXT,
    email TEXT,
    address TEXT,
    city TEXT,
    state TEXT NOT NULL DEFAULT 'Maharashtra',
    pincode TEXT,
    invoice_prefix TEXT DEFAULT 'INV-',
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Item Master (Stock Items)
CREATE TABLE IF NOT EXISTS items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id UUID NULL,
    name TEXT NOT NULL,
    sku TEXT NOT NULL,
    category TEXT DEFAULT 'General',
    unit_of_measure TEXT NOT NULL DEFAULT 'PCS', -- PCS, KGS, MTR, BOX, LTR, SET, etc.
    hsn_code TEXT,
    selling_price NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    cost_price NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    current_stock_qty NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    reorder_threshold NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    CONSTRAINT items_sku_unique UNIQUE (sku)
);

CREATE INDEX IF NOT EXISTS idx_items_business_id ON items(business_id);
CREATE INDEX IF NOT EXISTS idx_items_category ON items(category);

-- 3. Stock Movements (Audit Trail / Ledger of stock changes)
CREATE TABLE IF NOT EXISTS stock_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id UUID NULL,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('in', 'out')),
    quantity NUMERIC(12,2) NOT NULL CHECK (quantity > 0),
    reference_type TEXT NOT NULL DEFAULT 'manual_adjustment', -- 'purchase_receipt', 'manual_adjustment', 'invoice'
    reference_id UUID NULL,
    note TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_item_id ON stock_movements(item_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_business_id ON stock_movements(business_id);

-- 4. Party Master (Customers & Suppliers)
CREATE TABLE IF NOT EXISTS parties (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id UUID NULL,
    type TEXT NOT NULL CHECK (type IN ('customer', 'supplier', 'both')),
    name TEXT NOT NULL,
    gstin TEXT,
    phone TEXT,
    email TEXT,
    address TEXT,
    city TEXT,
    state TEXT NOT NULL DEFAULT 'Maharashtra',
    pincode TEXT,
    opening_balance NUMERIC(12,2) NOT NULL DEFAULT 0.00, -- Positive: Customer owes business / Business owes supplier
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_parties_business_id ON parties(business_id);
CREATE INDEX IF NOT EXISTS idx_parties_type ON parties(type);

-- 5. Invoices (Sales Invoices)
CREATE TABLE IF NOT EXISTS invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id UUID NULL,
    invoice_number TEXT NOT NULL UNIQUE,
    party_id UUID NOT NULL REFERENCES parties(id) ON DELETE RESTRICT,
    invoice_date DATE NOT NULL DEFAULT CURRENT_DATE,
    due_date DATE,
    place_of_supply TEXT NOT NULL,
    is_interstate BOOLEAN NOT NULL DEFAULT false,
    subtotal NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    cgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    sgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    igst_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    total_tax NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    grand_total NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    paid_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    status TEXT NOT NULL CHECK (status IN ('unpaid', 'partial', 'paid')) DEFAULT 'unpaid',
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invoices_party_id ON invoices(party_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status);
CREATE INDEX IF NOT EXISTS idx_invoices_business_id ON invoices(business_id);

-- 6. Invoice Line Items
CREATE TABLE IF NOT EXISTS invoice_line_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    item_name TEXT NOT NULL,
    hsn_code TEXT,
    unit TEXT NOT NULL DEFAULT 'PCS',
    quantity NUMERIC(12,2) NOT NULL CHECK (quantity > 0),
    rate NUMERIC(12,2) NOT NULL CHECK (rate >= 0),
    gst_rate NUMERIC(5,2) NOT NULL DEFAULT 18.00, -- e.g. 0, 5, 12, 18, 28
    taxable_amount NUMERIC(12,2) NOT NULL,
    cgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    sgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    igst_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    total_amount NUMERIC(12,2) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invoice_line_items_invoice_id ON invoice_line_items(invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_line_items_item_id ON invoice_line_items(item_id);

-- 7. Payments (Recorded against invoices)
CREATE TABLE IF NOT EXISTS payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id UUID NULL,
    invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
    party_id UUID NOT NULL REFERENCES parties(id) ON DELETE RESTRICT,
    payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
    amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
    payment_mode TEXT NOT NULL CHECK (payment_mode IN ('cash', 'bank_transfer', 'upi', 'cheque')),
    reference_no TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payments_invoice_id ON payments(invoice_id);
CREATE INDEX IF NOT EXISTS idx_payments_party_id ON payments(party_id);
CREATE INDEX IF NOT EXISTS idx_payments_business_id ON payments(business_id);

-- Function: Automatically update invoice paid_amount and status when payment is added
CREATE OR REPLACE FUNCTION update_invoice_payment_status()
RETURNS TRIGGER AS $$
DECLARE
    v_total_paid NUMERIC(12,2);
    v_grand_total NUMERIC(12,2);
BEGIN
    SELECT COALESCE(SUM(amount), 0) INTO v_total_paid
    FROM payments
    WHERE invoice_id = NEW.invoice_id;

    SELECT grand_total INTO v_grand_total
    FROM invoices
    WHERE id = NEW.invoice_id;

    UPDATE invoices
    SET paid_amount = v_total_paid,
        status = CASE 
            WHEN v_total_paid >= v_grand_total THEN 'paid'
            WHEN v_total_paid > 0 THEN 'partial'
            ELSE 'unpaid'
        END,
        updated_at = now()
    WHERE id = NEW.invoice_id;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER trg_update_invoice_payment
AFTER INSERT OR UPDATE OR DELETE ON payments
FOR EACH ROW
EXECUTE FUNCTION update_invoice_payment_status();

-- Function: Sync current stock quantity when a stock movement is logged
CREATE OR REPLACE FUNCTION apply_stock_movement()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.type = 'in' THEN
        UPDATE items
        SET current_stock_qty = current_stock_qty + NEW.quantity,
            updated_at = now()
        WHERE id = NEW.item_id;
    ELSIF NEW.type = 'out' THEN
        UPDATE items
        SET current_stock_qty = current_stock_qty - NEW.quantity,
            updated_at = now()
        WHERE id = NEW.item_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER trg_apply_stock_movement
AFTER INSERT ON stock_movements
FOR EACH ROW
EXECUTE FUNCTION apply_stock_movement();

-- Enable Row Level Security (RLS) on all tables (Single user / authenticated access for Phase 1)
ALTER TABLE company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE items ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE parties ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_line_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;

-- Allow authenticated users full access in Phase 1
CREATE POLICY "Allow all authenticated access to company_settings" ON company_settings FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow all authenticated access to items" ON items FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow all authenticated access to stock_movements" ON stock_movements FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow all authenticated access to parties" ON parties FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow all authenticated access to invoices" ON invoices FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow all authenticated access to invoice_line_items" ON invoice_line_items FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow all authenticated access to payments" ON payments FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Also allow anon read/write during development if testing without session
CREATE POLICY "Allow anon dev access to company_settings" ON company_settings FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon dev access to items" ON items FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon dev access to stock_movements" ON stock_movements FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon dev access to parties" ON parties FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon dev access to invoices" ON invoices FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon dev access to invoice_line_items" ON invoice_line_items FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon dev access to payments" ON payments FOR ALL TO anon USING (true) WITH CHECK (true);
