# StockFlow — Industrial Inventory & GST Billing Webapp

A full-stack Next.js + standalone PostgreSQL application designed for Indian manufacturers, wholesalers, and industrial distributors to manage SKU inventory, GST invoicing, party ledgers, and payments in one workspace.

## Tech Stack
- **Frontend**: Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS
- **Backend API**: Next.js Route Handlers (Node.js runtime), `pg` connection pool, parameterized SQL, ACID transactions
- **Authentication & Security**: Custom bcryptjs password hashing, PostgreSQL `sessions` table, HTTP-only cookies, CSRF tokens, rate limiting, and server-side RBAC
- **Database**: Standalone PostgreSQL 14+ (migrations in `database/migrations/`)
- **File Storage**: Independent local storage (`storage/uploads/`) behind a pluggable provider interface (`/api/files/*`)
- **Email**: Configurable SMTP via Nodemailer (logs verification/reset links to server stdout when SMTP is unconfigured in local dev)
- **PDF & Exports**: jsPDF + jsPDF-AutoTable (GST Tax Invoices, Payment Vouchers, Party Ledgers)

---

## Standalone PostgreSQL Setup

1. Create a PostgreSQL database (e.g., `stockflow`):
   ```sql
   CREATE DATABASE stockflow;
   ```
2. Run the SQL migrations in exact order:
   - `database/migrations/001_initial_schema.sql` — Auth, sessions, companies, profiles, settings, inventory, parties, invoices, payments, notifications, and uploaded files.
   - `database/migrations/002_functions_and_triggers.sql` — `updated_at` triggers, `update_invoice_payment_status()`, and `apply_stock_movement()`.
   *(Or inspect the consolidated schema in `database/schema.sql`.)*
3. Copy `.env.example` to `.env.local` and configure:
   - `DATABASE_URL`
   - `SESSION_SECRET` (use a strong random secret)
   - `APP_URL` (`http://localhost:3000`)
   - Optional SMTP settings (`EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASSWORD`, `EMAIL_FROM`)
4. Install dependencies and start the server:
   ```bash
   npm install
   npm run dev
   ```
5. Open [http://localhost:3000](http://localhost:3000), register at `/login`, and complete the **Create Company Workspace** onboarding form.
6. *(Optional)* Run `database/seeds/seed.sql` against your database after onboarding to populate demo inventory, parties, invoices, and payments into your company workspace.

See [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) for complete schema, trigger, API, and RBAC documentation.
