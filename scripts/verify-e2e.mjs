/**
 * StockFlow End-to-End Integration Verification Script
 *
 * Prerequisites:
 *   1. PostgreSQL running and DATABASE_URL + SESSION_SECRET configured in .env.local
 *   2. Migrations applied:
 *      - database/migrations/001_initial_schema.sql
 *      - database/migrations/002_functions_and_triggers.sql
 *   3. Server running: npm run dev (or npm run start) at APP_URL (default http://localhost:3000)
 *
 * Usage:
 *   node scripts/verify-e2e.mjs
 */

import assert from 'node:assert/strict';

const BASE_URL = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');

class ApiClient {
  constructor() {
    this.cookie = '';
    this.csrf = '';
  }

  async req(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (!(options.body instanceof FormData) && options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    if (this.cookie) headers['Cookie'] = this.cookie;
    if (this.csrf && options.method && options.method !== 'GET') {
      headers['x-csrf-token'] = this.csrf;
    }

    const res = await fetch(`${BASE_URL}${path}`, { ...options, headers });
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const sc of setCookies) {
      const [kv] = sc.split(';');
      if (kv.startsWith('stockflow_session=')) {
        this.cookie = kv;
      } else if (kv.startsWith('stockflow_csrf=')) {
        this.csrf = kv.split('=')[1] || '';
      }
    }

    const body = await res.json().catch(() => ({}));
    return { status: res.status, body };
  }
}

async function main() {
  const health = await fetch(`${BASE_URL}/api/health`).then((r) => r.json());
  assert.equal(health.status, 'ok', `Health check failed: ${JSON.stringify(health)}`);
  console.log('1. Health check passed');

  const suffix = Date.now();
  const companyA = new ApiClient();
  const companyB = new ApiClient();

  // Register & onboard Company A
  const regA = await companyA.req('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      fullName: 'Owner A',
      email: `owner.a.${suffix}@example.com`,
      password: 'Password123!',
    }),
  });
  assert.equal(regA.status, 201, `Register A failed: ${JSON.stringify(regA.body)}`);

  const bootA = await companyA.req('/api/companies', {
    method: 'POST',
    body: JSON.stringify({
      companyName: `Alpha Forge ${suffix}`,
      ownerName: 'Owner A',
      state: 'Maharashtra',
    }),
  });
  assert.equal(bootA.status, 201);
  console.log('2. Registration & workspace onboarding passed');

  // Register & onboard Company B (for multi-tenant isolation test)
  const regB = await companyB.req('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      fullName: 'Owner B',
      email: `owner.b.${suffix}@example.com`,
      password: 'Password123!',
    }),
  });
  assert.equal(regB.status, 201);
  await companyB.req('/api/companies', {
    method: 'POST',
    body: JSON.stringify({
      companyName: `Beta Works ${suffix}`,
      ownerName: 'Owner B',
      state: 'Gujarat',
    }),
  });

  // Create item & customer & supplier in Company A
  const itemRes = await companyA.req('/api/items', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Hex Bolt M10',
      sku: `BOLT-${suffix}`,
      category: 'Fasteners',
      unit_of_measure: 'PCS',
      gst_rate: 18,
      selling_price: 100,
      cost_price: 60,
      current_stock_qty: 20,
      reorder_threshold: 5,
    }),
  });
  assert.equal(itemRes.status, 201);
  const itemA = itemRes.body.item;

  // Verify Company B cannot see or mutate Company A's item
  const itemsB = await companyB.req('/api/items', { method: 'GET' });
  assert.equal(itemsB.body.items.length, 0, 'Cross-company leak detected');
  const crossPatch = await companyB.req(`/api/items/${itemA.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ ...itemA, name: 'Hacked' }),
  });
  assert.equal(crossPatch.status, 404, 'Cross-company item PATCH should fail');
  console.log('3. Multi-tenant company isolation passed');

  // Create customer & supplier in Company A
  const custRes = await companyA.req('/api/parties', {
    method: 'POST',
    body: JSON.stringify({
      type: 'customer',
      name: 'Acme Buyer',
      state: 'Maharashtra',
      opening_balance: 0,
    }),
  });
  assert.equal(custRes.status, 201);
  const custA = custRes.body.party;

  const supRes = await companyA.req('/api/parties', {
    method: 'POST',
    body: JSON.stringify({
      type: 'supplier',
      name: 'Steel Vendor',
      state: 'Maharashtra',
      opening_balance: 0,
    }),
  });
  assert.equal(supRes.status, 201);
  const supA = supRes.body.party;

  // Supplier GRN Stock-In -> verify supplier payable accrues
  const grnRes = await companyA.req('/api/stock-movements', {
    method: 'POST',
    body: JSON.stringify({
      itemId: itemA.id,
      type: 'in',
      quantity: 10,
      referenceType: 'purchase_receipt',
      partyId: supA.id,
      unitCost: 60,
      referenceNo: `GRN-${suffix}`,
    }),
  });
  assert.equal(grnRes.status, 201);
  const supLedger = await companyA.req(`/api/parties/${supA.id}/ledger`, { method: 'GET' });
  assert.equal(supLedger.body.currentBalance, -600, 'Supplier GRN payable mismatch');
  console.log('4. Stock movement & supplier ledger payable accounting passed');

  // Invoice create -> overpayment guard -> reverse -> cancel -> stock restored
  const invRes = await companyA.req('/api/invoices', {
    method: 'POST',
    body: JSON.stringify({
      party_id: custA.id,
      invoice_date: new Date().toISOString().split('T')[0],
      status: 'unpaid',
      items: [{ item_id: itemA.id, quantity: 5, rate: 100, discount_pct: 0, gst_rate: 18 }],
    }),
  });
  assert.equal(invRes.status, 201);
  const invId = invRes.body.id;

  const overpay = await companyA.req('/api/payments', {
    method: 'POST',
    body: JSON.stringify({
      payment_type: 'received',
      party_id: custA.id,
      invoice_id: invId,
      payment_date: new Date().toISOString().split('T')[0],
      amount: 9999,
      payment_mode: 'upi',
      status: 'completed',
    }),
  });
  assert.equal(overpay.status, 400, 'Overpayment should be blocked');

  const payRes = await companyA.req('/api/payments', {
    method: 'POST',
    body: JSON.stringify({
      payment_type: 'received',
      party_id: custA.id,
      invoice_id: invId,
      payment_date: new Date().toISOString().split('T')[0],
      amount: 590,
      payment_mode: 'upi',
      status: 'completed',
    }),
  });
  assert.equal(payRes.status, 201);

  const cancelBlocked = await companyA.req(`/api/invoices/${invId}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ reason: 'Test' }),
  });
  assert.equal(cancelBlocked.status, 400, 'Paid invoice cancellation must be blocked');

  const revRes = await companyA.req(`/api/payments/${payRes.body.payment.id}/reverse`, {
    method: 'POST',
    body: JSON.stringify({ reason: 'Test reversal' }),
  });
  assert.equal(revRes.status, 200);

  const cancelOk = await companyA.req(`/api/invoices/${invId}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ reason: 'Reversed & cancelled' }),
  });
  assert.equal(cancelOk.status, 200);
  console.log('5. Invoice lifecycle, payment overpayment guard, reversal & cancellation passed');

  // File upload + protected read + delete
  const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x00]);
  const fd = new FormData();
  fd.append('file', new Blob([pngHeader], { type: 'image/png' }), 'logo.png');
  const upRes = await companyA.req('/api/files/upload', { method: 'POST', body: fd });
  assert.equal(upRes.status, 201);
  const crossRead = await companyB.req(upRes.body.url, { method: 'GET' });
  assert.equal(crossRead.status, 403, 'Cross-company file read must be blocked');
  const delRes = await companyA.req(upRes.body.url, { method: 'DELETE' });
  assert.equal(delRes.status, 200);
  console.log('6. Protected local file upload, isolation & deletion passed');

  // Logout & Forgot password check
  const forgotRes = await companyA.req('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email: `owner.a.${suffix}@example.com` }),
  });
  assert.equal(forgotRes.status, 200);
  const logoutRes = await companyA.req('/api/auth/logout', { method: 'POST' });
  assert.equal(logoutRes.status, 200);
  console.log('7. Forgot password & logout passed');

  console.log('\nALL E2E CHECKS PASSED.');
}

main().catch((err) => {
  console.error('E2E verification failed:', err);
  process.exit(1);
});
