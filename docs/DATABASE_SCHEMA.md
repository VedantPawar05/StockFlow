# StockFlow — Standalone PostgreSQL Schema & Backend Architecture

This project runs directly on **standalone PostgreSQL** via the Node.js `pg` connection pool (`src/lib/server/db.ts`) and Next.js REST API routes (`src/app/api/*`). Zero BaaS or Supabase dependencies exist.

## 1. Database Files

- `database/migrations/001_initial_schema.sql` — Core tables, foreign keys, constraints, and indexes
- `database/migrations/002_functions_and_triggers.sql` — PostgreSQL triggers and atomic stock/payment integrity functions
- `database/schema.sql` — Consolidated schema (`001` + `002`)
- `database/seeds/seed.sql` — Idempotent demo data script for an onboarded company

---

## 2. Tables Overview

### Authentication & Sessions
| Table | Purpose |
|---|---|
| `users` | Email, bcrypt password hash, `full_name`, `email_verified`, `is_active`, `last_login_at` |
| `sessions` | SHA-256 hashed session token, `csrf_token`, `expires_at`, IP & user-agent metadata |
| `email_verification_tokens` | Single-use 24h hashed email verification tokens |
| `password_reset_tokens` | Single-use 1h hashed password recovery tokens |

### Multi-Tenant Business Tables (All scoped by `company_id NOT NULL`)
| Table | Purpose |
|---|---|
| `companies` | Company legal profile, GSTIN, PAN, state, address, logo URL |
| `profiles` | Maps `users(id)` to `companies(id)` and RBAC `role` (`owner`, `admin`, `accountant`, `inventory_manager`, `viewer`) |
| `company_settings` | Per-company GST (`default_gst_rate`, `auto_detect_gst`, `tax_exclusive`, `round_off_total`), invoice, inventory, and bank/UPI preferences |
| `categories` | Item categories per company (`UNIQUE (company_id, name)`) |
| `items` | SKU master, HSN, GST slab, prices, `current_stock_qty`, `reorder_threshold`, `is_active` |
| `parties` | Customers and suppliers (`customer`, `supplier`, `both`), GSTIN, state, `opening_balance`, `opening_balance_type`, `is_active` |
| `stock_movements` | Immutable audit trail (`in`/`out`, `purchase_receipt`, `manual_adjustment`, `invoice`, `invoice_cancellation`, `opening_stock`) |
| `invoices` | Sales GST invoices (`draft`, `unpaid`, `partial`, `paid`, `overdue`, `cancelled`) |
| `invoice_items` | Line items per invoice with discount and CGST/SGST/IGST breakdown |
| `payments` | Customer collections (`received`) and supplier payouts (`paid`) with reversal support |
| `notifications` | Persisted company notifications + operational alert tracking |
| `uploaded_files` | Company-scoped metadata for uploaded assets stored under `STORAGE_LOCAL_DIR` |

---

## 3. PostgreSQL Triggers

1. `trg_*_updated_at` (`set_updated_at()`): Maintains `updated_at` timestamps automatically.
2. `trg_apply_stock_movement` (`apply_stock_movement()`): Locks `items` row `FOR UPDATE`, verifies `company_id`, enforces `allow_negative_stock`, updates `current_stock_qty`, and updates `cost_price` on non-negative `'in'` movements.
3. `trg_update_invoice_payment` (`update_invoice_payment_status()`): Locks linked `invoices` row `FOR UPDATE` and recomputes `paid_amount` and `status` strictly from `payment_type = 'received' AND status = 'completed'`.

---

## 4. Backend API & RBAC Enforcement

All database access occurs exclusively on the server through parameterized queries (`$1, $2, ...`) inside `src/app/api/*`:
- `requireAuth(request, { allowedRoles })` resolves the HTTP-only session cookie against `sessions` + `users` + `profiles`, enforces `is_active = true`, verifies `x-csrf-token` and `Origin` on mutating requests, and derives `companyId` and `role` strictly from the database (never from request payloads).
- **RBAC Matrix**:
  - `owner`, `admin`: Full access including company/settings, account deactivation/reactivation, and logo uploads.
  - `accountant`: Parties, Invoices (create/edit/issue/cancel/delete draft), Payments (record/update/reverse), Reports, Read-only Inventory.
  - `inventory_manager`: Categories, Items (CRUD), Stock Movements (In/Out), Read-only Parties/Invoices/Reports.
  - `viewer`: Read-only access across company screens; all write endpoints return HTTP `403`.
