-- ============================================================================
-- StockFlow — Safe Demo Seed Script (Pure PostgreSQL)
--
-- Usage:
--   1. Run database/migrations/001_initial_schema.sql and 002_functions_and_triggers.sql
--   2. Register a user at /login and complete "Create Company Workspace"
--   3. Execute this file against your PostgreSQL database to populate demo data
--      inside your newly created company workspace.
-- ============================================================================

DO $$
DECLARE
    v_company_id UUID;
    v_cat_fasteners UUID;
    v_cat_raw UUID;
    v_cat_bearings UUID;
    v_cat_seals UUID;
    v_party_tata UUID;
    v_party_gujarat UUID;
    v_party_jindal UUID;
    v_party_precision UUID;
    v_item_bolt UUID;
    v_item_nut UUID;
    v_item_pipe UUID;
    v_item_bearing UUID;
    v_item_gasket UUID;
    v_inv_1 UUID;
    v_inv_2 UUID;
BEGIN
    SELECT id INTO v_company_id
    FROM public.companies
    ORDER BY created_at ASC
    LIMIT 1;

    IF v_company_id IS NULL THEN
        RAISE NOTICE 'No company workspace found. Register at /login and create a company workspace first, then run database/seeds/seed.sql.';
        RETURN;
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.items
        WHERE company_id = v_company_id AND sku = 'FAST-BOLT-M10-50'
    ) THEN
        RAISE NOTICE 'Demo seed data already exists for company %.', v_company_id;
        RETURN;
    END IF;

    INSERT INTO public.categories (company_id, name)
    VALUES
        (v_company_id, 'Fasteners'),
        (v_company_id, 'Raw Materials'),
        (v_company_id, 'Bearings'),
        (v_company_id, 'Seals & Gaskets')
    ON CONFLICT (company_id, name) DO NOTHING;

    SELECT id INTO v_cat_fasteners FROM public.categories WHERE company_id = v_company_id AND name = 'Fasteners';
    SELECT id INTO v_cat_raw FROM public.categories WHERE company_id = v_company_id AND name = 'Raw Materials';
    SELECT id INTO v_cat_bearings FROM public.categories WHERE company_id = v_company_id AND name = 'Bearings';
    SELECT id INTO v_cat_seals FROM public.categories WHERE company_id = v_company_id AND name = 'Seals & Gaskets';

    INSERT INTO public.parties (
        company_id, type, name, contact_person, gstin, phone, email, address, city, state, pincode,
        opening_balance, opening_balance_type, is_active
    )
    VALUES (
        v_company_id, 'customer', 'Tata Motors Vendor Hub', 'Rajesh Kulkarni', '27AABCT2345K1Z8',
        '+91 91234 56780', 'purchases@tatamotorsvendor.com', 'Chakan MIDC Industrial Park',
        'Pune', 'Maharashtra', '410501', 25000.00, 'receivable', true
    ) RETURNING id INTO v_party_tata;

    INSERT INTO public.parties (
        company_id, type, name, contact_person, gstin, phone, email, address, city, state, pincode,
        opening_balance, opening_balance_type, is_active
    )
    VALUES (
        v_company_id, 'customer', 'Gujarat Toolcraft Ltd', 'Meera Patel', '24AACCG1122D1Z4',
        '+91 98980 12345', 'procurement@gujarat-toolcraft.in', 'GIDC Engineering Estate',
        'Vadodara', 'Gujarat', '390010', 0.00, 'receivable', true
    ) RETURNING id INTO v_party_gujarat;

    INSERT INTO public.parties (
        company_id, type, name, contact_person, gstin, phone, email, address, city, state, pincode,
        opening_balance, opening_balance_type, is_active
    )
    VALUES (
        v_company_id, 'supplier', 'Jindal Steel & Alloys', 'Amitabh Singh', '27AAACJ8899E1Z0',
        '+91 98220 99887', 'sales@jindalalloys.com', 'Sector 18, Steel Market, Kalamboli',
        'Navi Mumbai', 'Maharashtra', '410218', 45000.00, 'payable', true
    ) RETURNING id INTO v_party_jindal;

    INSERT INTO public.parties (
        company_id, type, name, contact_person, gstin, phone, email, address, city, state, pincode,
        opening_balance, opening_balance_type, is_active
    )
    VALUES (
        v_company_id, 'supplier', 'Precision Fasteners & Screws', 'Suresh Verma', '23AABCP4455N1ZK',
        '+91 94250 88990', 'contact@precisionfasteners.in', 'Industrial Area Govindpura',
        'Bhopal', 'Madhya Pradesh', '462023', 12500.00, 'payable', true
    ) RETURNING id INTO v_party_precision;

    INSERT INTO public.items (
        company_id, category_id, name, sku, category, unit_of_measure, hsn_code,
        gst_rate, selling_price, cost_price, current_stock_qty, reorder_threshold, is_active
    )
    VALUES (
        v_company_id, v_cat_fasteners, 'Hex Bolt High Tensile M10x50', 'FAST-BOLT-M10-50',
        'Fasteners', 'PCS', '73181500', 18.00, 14.50, 9.80, 0.00, 100.00, true
    ) RETURNING id INTO v_item_bolt;

    INSERT INTO public.items (
        company_id, category_id, name, sku, category, unit_of_measure, hsn_code,
        gst_rate, selling_price, cost_price, current_stock_qty, reorder_threshold, is_active
    )
    VALUES (
        v_company_id, v_cat_fasteners, 'Nylon Lock Nut M10', 'FAST-NUT-NYL-M10',
        'Fasteners', 'PCS', '73181600', 18.00, 4.20, 2.50, 0.00, 150.00, true
    ) RETURNING id INTO v_item_nut;

    INSERT INTO public.items (
        company_id, category_id, name, sku, category, unit_of_measure, hsn_code,
        gst_rate, selling_price, cost_price, current_stock_qty, reorder_threshold, is_active
    )
    VALUES (
        v_company_id, v_cat_raw, 'SS 304 Seamless Pipe 25mm OD', 'RAW-PIPE-SS304-25',
        'Raw Materials', 'MTR', '73044100', 18.00, 480.00, 390.00, 0.00, 20.00, true
    ) RETURNING id INTO v_item_pipe;

    INSERT INTO public.items (
        company_id, category_id, name, sku, category, unit_of_measure, hsn_code,
        gst_rate, selling_price, cost_price, current_stock_qty, reorder_threshold, is_active
    )
    VALUES (
        v_company_id, v_cat_bearings, 'Deep Groove Ball Bearing 6204-2RS', 'BEAR-6204-2RS',
        'Bearings', 'PCS', '84821010', 18.00, 185.00, 135.00, 0.00, 25.00, true
    ) RETURNING id INTO v_item_bearing;

    INSERT INTO public.items (
        company_id, category_id, name, sku, category, unit_of_measure, hsn_code,
        gst_rate, selling_price, cost_price, current_stock_qty, reorder_threshold, is_active
    )
    VALUES (
        v_company_id, v_cat_seals, 'EPDM Rubber Flange Gasket 2 inch', 'SEAL-GASK-EPDM-2',
        'Seals & Gaskets', 'PCS', '40169320', 18.00, 42.00, 28.00, 0.00, 50.00, true
    ) RETURNING id INTO v_item_gasket;

    INSERT INTO public.stock_movements (
        company_id, item_id, party_id, type, quantity, unit_cost, reference_type, reference_no, note, created_at
    )
    VALUES
        (v_company_id, v_item_bolt, v_party_precision, 'in', 1500.00, 9.80, 'purchase_receipt', 'GRN-DEMO-01', 'Initial procurement batch', now() - INTERVAL '14 days'),
        (v_company_id, v_item_bolt, NULL, 'out', 50.00, NULL, 'manual_adjustment', 'ADJ-DEMO-01', 'Testing sample dispatch', now() - INTERVAL '5 days'),
        (v_company_id, v_item_nut, v_party_precision, 'in', 100.00, 2.50, 'purchase_receipt', 'GRN-DEMO-02', 'Fasteners delivery', now() - INTERVAL '8 days'),
        (v_company_id, v_item_nut, NULL, 'out', 20.00, NULL, 'manual_adjustment', 'ADJ-DEMO-02', 'Shopfloor assembly release', now() - INTERVAL '2 days'),
        (v_company_id, v_item_pipe, v_party_jindal, 'in', 15.00, 390.00, 'purchase_receipt', 'GRN-DEMO-03', 'Seamless pipe lot', now() - INTERVAL '6 days'),
        (v_company_id, v_item_bearing, NULL, 'in', 115.00, 135.00, 'opening_stock', 'OPENING', 'Opening warehouse stock', now() - INTERVAL '15 days'),
        (v_company_id, v_item_gasket, NULL, 'in', 120.00, 28.00, 'opening_stock', 'OPENING', 'Opening warehouse stock', now() - INTERVAL '15 days');

    INSERT INTO public.invoices (
        company_id, invoice_number, party_id, invoice_date, due_date, payment_terms,
        place_of_supply, is_interstate, subtotal, discount_total, cgst_amount, sgst_amount, igst_amount,
        total_tax, round_off, grand_total, paid_amount, status, stock_deducted, notes
    )
    VALUES (
        v_company_id, 'INV-DEMO-0001', v_party_tata, CURRENT_DATE - INTERVAL '12 days', CURRENT_DATE + INTERVAL '18 days',
        'Net 30 Days', 'Maharashtra', false, 14500.00, 0.00, 1305.00, 1305.00, 0.00,
        2610.00, 0.00, 17110.00, 0.00, 'unpaid', true, 'Dispatched via MIDC transport'
    ) RETURNING id INTO v_inv_1;

    INSERT INTO public.invoice_items (
        company_id, invoice_id, item_id, item_name, hsn_code, unit,
        quantity, rate, discount_pct, discount_amount, gst_rate,
        taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount
    )
    VALUES (
        v_company_id, v_inv_1, v_item_bolt, 'Hex Bolt High Tensile M10x50', '73181500', 'PCS',
        1000.00, 14.50, 0.00, 0.00, 18.00,
        14500.00, 1305.00, 1305.00, 0.00, 17110.00
    );

    INSERT INTO public.stock_movements (
        company_id, item_id, party_id, type, quantity, reference_type, reference_id, reference_no, note, created_at
    )
    VALUES (
        v_company_id, v_item_bolt, v_party_tata, 'out', 1000.00, 'invoice', v_inv_1, 'INV-DEMO-0001',
        'Dispatched on Invoice INV-DEMO-0001', now() - INTERVAL '12 days'
    );

    INSERT INTO public.invoices (
        company_id, invoice_number, party_id, invoice_date, due_date, payment_terms,
        place_of_supply, is_interstate, subtotal, discount_total, cgst_amount, sgst_amount, igst_amount,
        total_tax, round_off, grand_total, paid_amount, status, stock_deducted, notes
    )
    VALUES (
        v_company_id, 'INV-DEMO-0002', v_party_gujarat, CURRENT_DATE - INTERVAL '3 days', CURRENT_DATE + INTERVAL '27 days',
        'Net 30 Days', 'Gujarat', true, 9250.00, 0.00, 0.00, 0.00, 1665.00,
        1665.00, 0.00, 10915.00, 0.00, 'unpaid', true, 'Inter-state IGST supply'
    ) RETURNING id INTO v_inv_2;

    INSERT INTO public.invoice_items (
        company_id, invoice_id, item_id, item_name, hsn_code, unit,
        quantity, rate, discount_pct, discount_amount, gst_rate,
        taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount
    )
    VALUES (
        v_company_id, v_inv_2, v_item_bearing, 'Deep Groove Ball Bearing 6204-2RS', '84821010', 'PCS',
        50.00, 185.00, 0.00, 0.00, 18.00,
        9250.00, 0.00, 0.00, 1665.00, 10915.00
    );

    INSERT INTO public.stock_movements (
        company_id, item_id, party_id, type, quantity, reference_type, reference_id, reference_no, note, created_at
    )
    VALUES (
        v_company_id, v_item_bearing, v_party_gujarat, 'out', 50.00, 'invoice', v_inv_2, 'INV-DEMO-0002',
        'Dispatched on Invoice INV-DEMO-0002', now() - INTERVAL '3 days'
    );

    INSERT INTO public.payments (
        company_id, transaction_number, payment_type, invoice_id, party_id,
        payment_date, amount, payment_mode, status, reference_no, notes
    )
    VALUES
        (v_company_id, 'TXN-DEMO-0001', 'received', v_inv_1, v_party_tata, CURRENT_DATE - INTERVAL '10 days', 17110.00, 'bank_transfer', 'completed', 'NEFT908127361', 'Full payment settled'),
        (v_company_id, 'TXN-DEMO-0002', 'received', v_inv_2, v_party_gujarat, CURRENT_DATE - INTERVAL '1 day', 5000.00, 'upi', 'completed', 'UPI-9923847291', 'First advance installment');

    RAISE NOTICE 'Demo data seeded successfully for company %.', v_company_id;
END $$;
