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

---

## Quick Start (Local Development)

### Prerequisites
- Node.js 18+
- PostgreSQL 14+

### 1. Create Database & Apply Migrations

Create a local PostgreSQL database and apply the migrations in exact order:

1. `database/migrations/001_initial_schema.sql` — Core auth, session, company, inventory, party, invoice, payment, notification, and file tables.
2. `database/migrations/002_functions_and_triggers.sql` — `set_updated_at()`, triggers, `update_invoice_payment_status()`, and `apply_stock_movement()`.
3. `database/migrations/003_team_invitations_and_indexes.sql` — `team_invitations` table and composite pagination indexes.

*(See [database/schema.sql](database/schema.sql) for the consolidated reference schema and [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) for table/API documentation.)*

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and provide your own local values:

- `DATABASE_URL` — Local PostgreSQL connection string (`postgresql://<DB_USER>:<DB_PASSWORD>@<DB_HOST>:5432/<DB_NAME>`)
- `SESSION_SECRET` — Strong random 64-character hex secret generated locally (e.g. via `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
- `APP_URL` — Local application URL (`http://localhost:3000`)
- `REQUIRE_EMAIL_VERIFICATION` — Set to `false` for local dev without SMTP (`true` in production with SMTP configured)
- `STORAGE_DRIVER` & `STORAGE_LOCAL_DIR` — Local file storage driver configuration (`local` / `./storage/uploads`)
- Optional SMTP keys (`EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASSWORD`, `EMAIL_FROM`)

Never commit `.env` or `.env.local` to version control.

### 3. Install Dependencies & Start the Server

Starting Next.js launches **both** the frontend UI and backend REST APIs (`/api/*`):

```bash
npm install
npm run dev
```

Or build and run in production mode:

```bash
npm run build
npm run start
```

### 4. Create Your Local Account & Workspace

1. Open `http://localhost:3000/login` and switch to **Create Account**.
2. Register your own local user credentials (8+ character password).
3. Complete the **Create Company Workspace** onboarding form to initialize your company profile, GST state, and `owner` role.
4. *(Optional)* Invite additional team members with `admin`, `accountant`, `inventory_manager`, or `viewer` roles from **Settings → Team & Roles** (`/settings?tab=team`).

---

## Available Scripts

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Next.js development server (frontend + `/api/*` backend) |
| `npm run build` | Build production Next.js bundle |
| `npm run start` | Start production server (after `npm run build`) |
| `npm run lint` | Run ESLint (`next lint`) |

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
│   └── schema.sql
├── docs/
│   ├── screenshots/
│   └── DATABASE_SCHEMA.md
└── src/
    ├── app/
    │   ├── api/                 # Backend REST endpoints (auth, items, parties, invoices, payments, reports, team, files)
    │   ├── dashboard/           # Executive KPIs & overview
    │   ├── invoices/            # GST billing list, create/edit draft, preview, detail
    │   ├── items/               # Inventory SKUs, Stock In/Out, movement log
    │   ├── login/               # Sign in, sign up, verification, password reset, invite acceptance
    │   ├── parties/             # Customers, suppliers, party ledger
    │   ├── payments/            # Collections, payouts, payment receipts
    │   ├── reports/             # Sales, inventory, financial, GST reports
    │   └── settings/            # Workspace settings, RBAC team management, account security
    ├── components/              # Layout shell, header search, reusable UI primitives
    └── lib/                     # GST math, PDF export, Excel export, RBAC, validation, server DB/auth/email/storage
```
