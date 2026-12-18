# StockFlow — Industrial Inventory & GST Billing Webapp

A full-stack Next.js 14 and standalone PostgreSQL B2B inventory, GST invoicing, party ledger, and settlement management platform built for Indian manufacturers, wholesalers, and industrial distributors.

---

## Key Capabilities

- **Multi-Tenant Workspaces & RBAC**: Strict company isolation enforced on every backend route (`owner`, `admin`, `accountant`, `inventory_manager`, `viewer`), complete with team email invitations, token acceptance, role assignment, and member suspension/removal.
- **Custom Authentication & Sessions**: `bcryptjs` password hashing, PostgreSQL-backed sessions (`httpOnly`, `sameSite=lax` cookies), HMAC-hashed verification/reset/session tokens, timing-safe CSRF validation, cross-origin protection, and endpoint rate limiting.
- **Inventory & Atomic Stock Movements**: SKU/HSN catalog, Stock In (GRN purchase receipts with optional supplier crediting), Stock Out (manual adjustments), reorder alerts, category/status filtering, and transactional PostgreSQL trigger updates (`apply_stock_movement()`).
- **B2B Parties & Running Ledgers**: Customers, suppliers, dual-role parties, opening balances (`receivable`/`payable`), and chronological statement ledgers aggregating invoices, GRN stock receipts, and completed payments with PDF/Excel export.
- **GST Invoicing & PDF Statements**: Intra-state (CGST + SGST) and inter-state (IGST) calculation based on place of supply, tax-exclusive and tax-inclusive pricing, line-item discounts, round-off, draft editing/issuance, invoice cancellation with stock restoration, and multi-page A4 `jsPDF` tax invoices.
- **Payments & Reconciliation**: Collections (`received`) and payouts (`paid`), UPI/NEFT/RTGS/Cheque/Cash method tracking, invoice overpayment prevention, payment reversal triggers (`update_invoice_payment_status()`), and payment receipts.
- **Analytics & GST Reports**: Interactive Sales, Inventory, Financial, and GST Filing (B2B + HSN summaries) reports with SVG charts, date-range filters, print layout, PDF summary, and Excel workbook export.

---

## Application Screenshots

### 1. Authentication & Workspace Login (`/login`)
Custom session-backed sign-in, account creation, email verification, password recovery, and workspace team-invite onboarding.

![StockFlow Login Screen](docs/screenshots/01-login.png)

### 2. Business Overview Dashboard (`/dashboard`)
Real-time KPI cards, 7-day warehouse inflow/outflow comparison, RBAC-aware Quick Actions, recent GST invoices, and low-stock replenishment alerts.

![StockFlow Dashboard Overview](docs/screenshots/02-dashboard.png)

### 3. Inventory Management (`/items`)
Server-paginated SKU inventory with category/stock-status filtering, sorting, Stock In (GRN), Stock Out, Low Stock Alert tab, and Stock Movement History.

![Inventory Management](docs/screenshots/03-inventory.png)

### 4. B2B Parties Directory (`/parties`)
Customer & supplier management with GSTIN validation, state filters, live receivable/payable balances, and one-click party ledger navigation.

![Parties Directory](docs/screenshots/04-parties.png)

### 5. GST Invoices Workspace (`/invoices`)
Server-paginated GST invoice table with date/status filters, sorting, draft lifecycle actions, and PDF generation.

![GST Invoices List](docs/screenshots/05-invoices.png)

### 6. GST Tax Invoice Preview (`/invoices?tab=preview`)
Tax invoice preview matching A4 PDF output with GSTIN/Place-of-Supply metadata, HSN line breakdown, Amount in Words (INR), and CGST/SGST/IGST totals.

![GST Invoice Preview](docs/screenshots/06-invoice-preview.png)

### 7. Payments & Settlement Ledger (`/payments`)
Customer collections, supplier payouts, payment-method channel share breakdown, and transaction reversal tracking.

![Payments and Settlement Ledger](docs/screenshots/07-payments.png)

### 8. Reports & Analytics (`/reports`)
Sales trend chart, top-selling SKUs, top customers, inventory valuation velocity, cashflow summary, and GSTR-1 HSN summaries.

![Reports and Analytics](docs/screenshots/08-reports.png)

### 9. Settings & Team Role Management (`/settings?tab=team`)
Company profile, GST & tax rules, invoice/inventory/payment preferences, account security, and RBAC team invitations & role management.

![Settings and Team Role Management](docs/screenshots/09-settings-team.png)

---

## Tech Stack

- **Frontend**: Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS
- **Backend API**: Next.js Route Handlers (`src/app/api/**`), Node.js runtime, `pg` connection pool, parameterized SQL & ACID transactions
- **Database**: Standalone PostgreSQL (SQL migrations in `database/migrations/`)
- **PDF & Exports**: `jspdf` + `jspdf-autotable`, XML SpreadsheetML (`.xls`) workbook generator
- **Email & Storage**: `nodemailer` SMTP (logs links to server output in local dev when SMTP is unconfigured) and local upload storage (`storage/uploads/`) validated by magic bytes & SVG sanitization
- **Testing**: `vitest` (unit, security static/unit, and PostgreSQL/API integration suites) and `@playwright/test` (E2E browser suite)

---

## Quick Start (Local Development)

### Prerequisites
- Node.js 18+ (tested on Node 22/24)
- PostgreSQL 14+ (verified on local PostgreSQL 18 on port `5432`)

### 1. Create Databases & Run Migrations

Create separate development (`stockflow_dev`) and test (`stockflow_test`) databases in PostgreSQL, then run the migrations in exact order:

1. `database/migrations/001_initial_schema.sql` — Core auth, session, company, inventory, party, invoice, payment, notification, and file tables.
2. `database/migrations/002_functions_and_triggers.sql` — `set_updated_at()`, triggers, `update_invoice_payment_status()`, and `apply_stock_movement()`.
3. `database/migrations/003_team_invitations_and_indexes.sql` — `team_invitations` table and composite pagination indexes.

*(See [database/schema.sql](database/schema.sql) for the consolidated reference schema and [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) for table/API documentation.)*

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and configure:

- `DATABASE_URL` — PostgreSQL connection string for local dev (`postgresql://postgres:<password>@localhost:5432/stockflow_dev`)
- `TEST_DATABASE_URL` — Separate PostgreSQL connection string for automated tests (`postgresql://postgres:<password>@localhost:5432/stockflow_test`)
- `SESSION_SECRET` — Strong random 64-char hex secret
- `APP_URL` — `http://localhost:3000`
- `REQUIRE_EMAIL_VERIFICATION` — `false` for local dev (`true` when SMTP is configured)

### 3. Install Dependencies & Start the Server

Starting Next.js launches **both** the UI and backend REST APIs (`/api/*`):

```powershell
Set-Location 'c:\projects\Billing System\stock-billing-webapp'
npm install
npm run dev
```

Or build and run in production mode:

```powershell
npm run build
npm run start
```

### 4. Sign In (Seeded Local Demo Credentials)

If you seeded the local demo workspace (and optionally populated sample inventory/parties/invoices with `database/seeds/seed.sql`), open `http://localhost:3000/login` and sign in with:

- **Email**: `Admin@123gmail.com`
- **Password**: `Admin@123`

*(Note: Seeded credentials are intended strictly for local development/testing.)*

---

## Available Scripts

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Next.js development server (frontend + `/api/*` backend) |
| `npm run build` | Build production Next.js bundle |
| `npm run start` | Start production server (after `npm run build`) |
| `npm run lint` | Run ESLint (`next lint`) |
| `npm run test` | Run all Vitest suites (`tests/unit`, `tests/security`, `tests/integration`) |
| `npm run test:unit` | Run unit tests (GST math, accounting/ledger helpers, RBAC, validation) |
| `npm run test:security` | Run static & unit security checks (CSRF, cookies, SVG upload checks, secret isolation) |
| `npm run test:integration` | Run live PostgreSQL + API integration tests (requires `TEST_DATABASE_URL` / `DATABASE_URL`) |
| `npm run test:e2e` | Run Playwright E2E browser tests (requires `TEST_DATABASE_URL` / `DATABASE_URL`) |

---

## Role-Based Access Control (RBAC)

| Role | Company Settings & Team | Inventory & Stock | Parties | Invoices | Payments | Reports & Read Views |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Owner** | Full Access | Full Access | Full Access | Full Access | Full Access | Full Access |
| **Admin** | Manage Settings & Team (except admin creation/removal) | Full Access | Full Access | Full Access | Full Access | Full Access |
| **Accountant** | Read-Only (can manage own password/account) | Read-Only | Full Access | Full Access | Full Access | Full Access |
| **Inventory Manager** | Read-Only (can manage own password/account) | Full Access | Read-Only | Read-Only | Read-Only | Full Access |
| **Viewer** | Read-Only (can manage own password/account) | Read-Only | Read-Only | Read-Only | Read-Only | Read-Only |

---

## Project Structure

```text
stock-billing-webapp/
├── database/
│   ├── migrations/
│   │   ├── 001_initial_schema.sql
│   │   ├── 002_functions_and_triggers.sql
│   │   └── 003_team_invitations_and_indexes.sql
│   ├── seeds/
│   │   └── seed.sql
│   └── schema.sql
├── docs/
│   ├── screenshots/
│   └── DATABASE_SCHEMA.md
├── src/
│   ├── app/
│   │   ├── api/                 # Backend REST endpoints (auth, items, parties, invoices, payments, reports, team, files)
│   │   ├── dashboard/           # Executive KPIs & overview
│   │   ├── invoices/            # GST billing list, create/edit draft, preview, detail
│   │   ├── items/               # Inventory SKUs, Stock In/Out, movement log
│   │   ├── login/               # Sign in, sign up, verification, password reset, invite acceptance
│   │   ├── parties/             # Customers, suppliers, party ledger
│   │   ├── payments/            # Collections, payouts, payment receipts
│   │   ├── reports/             # Sales, inventory, financial, GST reports
│   │   └── settings/            # Workspace settings, RBAC team management, account security
│   ├── components/              # Layout shell, header search, reusable UI primitives
│   └── lib/                     # GST math, PDF export, Excel export, RBAC, validation, server DB/auth/email/storage
└── tests/
    ├── e2e/                     # Playwright E2E workflows
    ├── integration/             # Live PostgreSQL + API integration suite
    ├── security/                # Static & runtime security checks
    └── unit/                    # Unit tests
```
