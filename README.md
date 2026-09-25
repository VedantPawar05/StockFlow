# BharatStock — Stock & Billing Webapp (Phase 1 MVP)

A full-stack web application designed for small industrial businesses (manufacturers, wholesalers, and traders) to track stock/materials and manage GST billing + payments in one place.

## Tech Stack
- **Frontend**: Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, Lucide Icons
- **Backend/DB**: Supabase (PostgreSQL with Row Level Security and triggers)
- **PDF Invoicing**: jsPDF with jsPDF-AutoTable (Indian GST Tax Invoice compliance)
- **Architecture**: Single-tenant for Phase 1 with nullable `business_id` columns across all tables for future multi-tenancy.

---

## Features Built in Phase 1

1. **Authentication**
   - Single-user email/password login integrated with Supabase Auth.
   - Demo-mode fallback when local offline mode is active.

2. **Item Master & Stock Management**
   - Full CRUD for inventory items: Name, SKU, Category, UOM (PCS, KGS, MTR, BOX, etc.), HSN code, Selling/Cost Price, Stock Quantity, and Reorder Threshold.
   - **Stock-In Entry (Purchase Receipt)**: Increases stock quantity and logs movement.
   - **Stock-Out Entry (Manual Adjustment)**: Decreases stock quantity for samples, damage, or adjustments.
   - **Stock Movement History**: Real-time audit trail table (item, delta, type in/out, timestamp, note).
   - **Low-Stock View**: Filter tab displaying items at or below reorder threshold.

3. **Party Master (Customers & Suppliers)**
   - CRUD for buyers and vendors: Name, GSTIN (optional), Phone, Address, State, Opening Balance.
   - Direct link to Party Ledger statements.

4. **Sales & GST Invoicing**
   - Create invoice: Select customer -> auto-pulls customer state and GSTIN.
   - **GST State-Match Rule**:
     - Intra-state (Customer State == Business State): Automatically calculates CGST + SGST (split equally).
     - Inter-state (Customer State != Business State): Automatically calculates 100% IGST.
   - **Line Items**: Auto-pulls item name, HSN, unit, and default rate from Item Master.
   - **Automated Stock Deduction**: Deducts stock and logs movement record (`reference_type = 'invoice'`) upon invoice creation.
   - **Downloadable PDF Tax Invoice**: Vector PDF format with company banner, HSN breakdown, GST totals, amount in words, and signature block.
   - **Invoice List View**: Tracks status (`unpaid`, `partial`, `paid`), totals, balance due, and quick actions.

5. **Payments & Party Ledger**
   - Record payment against specific invoice (full or partial) via Bank Transfer, UPI, Cash, or Cheque.
   - Automatically recalculates invoice paid amount and marks status as `paid`, `partial`, or `unpaid`.
   - **Party Ledger View**: Chronological statement of account with opening balance, invoices (debit), payments (credit), and running balance.
   - Printable statement view.

6. **Executive Dashboard**
   - 4 Core KPIs:
     - **Total Stock Value** (inventory asset valuation)
     - **Low-Stock Item Count** (alert badge)
     - **Total Outstanding Receivables** (customer dues)
     - **Total Outstanding Payables** (supplier balances)
   - Quick action shortcuts (New Invoice, Stock In, Add Item, Record Payment).
   - Recent invoices and critical low-stock alert previews.

---

## Local Development Setup

### 1. Ensure Node.js is available in PATH
If Node is installed in `~/.local/node/bin`:
```bash
export PATH="$HOME/.local/node/bin:$PATH"
```

### 2. Install dependencies
```bash
npm install
```

### 3. Run development server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Supabase Setup (Optional for Cloud Mode)

1. Create a project on [Supabase](https://supabase.com).
2. Go to the **SQL Editor** in Supabase and run:
   - `supabase/migrations/001_initial_schema.sql` (creates tables, indices, triggers, and RLS policies).
   - `supabase/seed.sql` (populates initial company profile, sample items, customers, suppliers, invoices, and payments).
3. Copy your Supabase Project URL and Anon Key into `.env.local`:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key-here
   ```
