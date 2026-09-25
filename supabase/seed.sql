-- Seed Data for Stock & Billing Webapp

-- 1. Default Company Profile
INSERT INTO company_settings (id, company_name, gstin, phone, email, address, city, state, pincode, invoice_prefix)
VALUES (
    'a0000000-0000-0000-0000-000000000001',
    'Bharat Industrial Corporation',
    '27AAACB2234M1Z2',
    '+91 98765 43210',
    'billing@bharatindustrial.com',
    'Plot 42, MIDC Industrial Area, Phase II',
    'Pune',
    'Maharashtra',
    '411019',
    'INV-2026-'
) ON CONFLICT (id) DO NOTHING;

-- 2. Parties (Customers and Suppliers)
INSERT INTO parties (id, type, name, gstin, phone, email, address, city, state, pincode, opening_balance)
VALUES
    ('b0000000-0000-0000-0000-000000000001', 'customer', 'Tata Motors Vendor Hub', '27AABCT2345K1Z8', '+91 91234 56780', 'purchases@tatamotorsvendor.com', 'Chakan MIDC Industrial Park', 'Pune', 'Maharashtra', '410501', 25000.00),
    ('b0000000-0000-0000-0000-000000000002', 'customer', 'Gujarat Toolcraft Ltd', '24AACCG1122D1Z4', '+91 98980 12345', 'procurement@gujarat-toolcraft.in', 'GIDC Engineering Estate', 'Vadodara', 'Gujarat', '390010', 0.00),
    ('b0000000-0000-0000-0000-000000000003', 'supplier', 'Jindal Steel & Alloys', '27AAACJ8899E1Z0', '+91 98220 99887', 'sales@jindalalloys.com', 'Sector 18, Steel Market, Kalamboli', 'Navi Mumbai', 'Maharashtra', '410218', 45000.00),
    ('b0000000-0000-0000-0000-000000000004', 'supplier', 'Precision Fasteners & Screws', '23AABCP4455N1ZK', '+91 94250 88990', 'contact@precisionfasteners.in', 'Industrial Area Govindpura', 'Bhopal', 'Madhya Pradesh', '462023', 12500.00)
ON CONFLICT (id) DO NOTHING;

-- 3. Item Master (Stock Items)
INSERT INTO items (id, name, sku, category, unit_of_measure, hsn_code, selling_price, cost_price, current_stock_qty, reorder_threshold)
VALUES
    ('c0000000-0000-0000-0000-000000000001', 'Hex Bolt High Tensile M10x50', 'FAST-BOLT-M10-50', 'Fasteners', 'PCS', '73181500', 14.50, 9.80, 450.00, 100.00),
    ('c0000000-0000-0000-0000-000000000002', 'Nylon Lock Nut M10', 'FAST-NUT-NYL-M10', 'Fasteners', 'PCS', '73181600', 4.20, 2.50, 80.00, 150.00), -- Low Stock!
    ('c0000000-0000-0000-0000-000000000003', 'SS 304 Seamless Pipe 25mm OD', 'RAW-PIPE-SS304-25', 'Raw Materials', 'MTR', '73044100', 480.00, 390.00, 15.00, 20.00), -- Low Stock!
    ('c0000000-0000-0000-0000-000000000004', 'Deep Groove Ball Bearing 6204-2RS', 'BEAR-6204-2RS', 'Bearings', 'PCS', '84821010', 185.00, 135.00, 65.00, 25.00),
    ('c0000000-0000-0000-0000-000000000005', 'EPDM Rubber Flange Gasket 2 inch', 'SEAL-GASK-EPDM-2', 'Seals & Gaskets', 'PCS', '40169320', 42.00, 28.00, 120.00, 50.00)
ON CONFLICT (id) DO NOTHING;

-- 4. Initial Stock Movements
INSERT INTO stock_movements (id, item_id, type, quantity, reference_type, note, created_at)
VALUES
    ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'in', 500.00, 'purchase_receipt', 'Initial stock from PO-2026-08', now() - INTERVAL '10 days'),
    ('d0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000001', 'out', 50.00, 'manual_adjustment', 'Testing machine sample dispatch', now() - INTERVAL '5 days'),
    ('d0000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-000000000002', 'in', 100.00, 'purchase_receipt', 'Direct delivery from vendor', now() - INTERVAL '8 days'),
    ('d0000000-0000-0000-0000-000000000004', 'c0000000-0000-0000-0000-000000000002', 'out', 20.00, 'manual_adjustment', 'Shopfloor assembly release', now() - INTERVAL '2 days')
ON CONFLICT (id) DO NOTHING;

-- 5. Sample Invoices
INSERT INTO invoices (id, invoice_number, party_id, invoice_date, due_date, place_of_supply, is_interstate, subtotal, cgst_amount, sgst_amount, igst_amount, total_tax, grand_total, paid_amount, status, notes)
VALUES
    ('e0000000-0000-0000-0000-000000000001', 'INV-2026-0001', 'b0000000-0000-0000-0000-000000000001', CURRENT_DATE - INTERVAL '12 days', CURRENT_DATE + INTERVAL '18 days', 'Maharashtra', false, 14500.00, 1305.00, 1305.00, 0.00, 2610.00, 17110.00, 17110.00, 'paid', 'Payment received via NEFT'),
    ('e0000000-0000-0000-0000-000000000002', 'INV-2026-0002', 'b0000000-0000-0000-0000-000000000002', CURRENT_DATE - INTERVAL '3 days', CURRENT_DATE + INTERVAL '27 days', 'Gujarat', true, 9250.00, 0.00, 0.00, 1665.00, 1665.00, 10915.00, 5000.00, 'partial', 'Part payment received via UPI')
ON CONFLICT (id) DO NOTHING;

-- Line Items for Invoices
INSERT INTO invoice_line_items (invoice_id, item_id, item_name, hsn_code, unit, quantity, rate, gst_rate, taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount)
VALUES
    ('e0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'Hex Bolt High Tensile M10x50', '73181500', 'PCS', 1000.00, 14.50, 18.00, 14500.00, 1305.00, 1305.00, 0.00, 17110.00),
    ('e0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000004', 'Deep Groove Ball Bearing 6204-2RS', '84821010', 'PCS', 50.00, 185.00, 18.00, 9250.00, 0.00, 0.00, 1665.00, 10915.00)
ON CONFLICT DO NOTHING;

-- 6. Sample Payments
INSERT INTO payments (id, invoice_id, party_id, payment_date, amount, payment_mode, reference_no, notes)
VALUES
    ('f0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', CURRENT_DATE - INTERVAL '10 days', 17110.00, 'bank_transfer', 'NEFT908127361', 'Full payment settled'),
    ('f0000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000002', CURRENT_DATE - INTERVAL '1 days', 5000.00, 'upi', 'UPI-9923847291', 'First advance installment')
ON CONFLICT (id) DO NOTHING;
