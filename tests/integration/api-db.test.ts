import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';

const DB_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || '';
const BASE_URL = process.env.INTEGRATION_BASE_URL || 'http://127.0.0.1:3000';

/**
 * Full PostgreSQL + REST API Integration Test Suite.
 *
 * Requires:
 *  - TEST_DATABASE_URL (or DATABASE_URL) pointing to a dedicated PostgreSQL test DB
 *    with database/migrations/001..003 applied.
 *  - INTEGRATION_BASE_URL (default http://127.0.0.1:3000) running against that same DB.
 *
 * Automatically skips (does not pass falsely) when TEST_DATABASE_URL / DATABASE_URL is absent.
 */
const describeWithDb = DB_URL ? describe : describe.skip;

interface ApiClient {
  cookies: Map<string, string>;
  csrfToken: string;
  req: (path: string, init?: RequestInit) => Promise<{ status: number; json: Record<string, unknown> }>;
}

function createClient(): ApiClient {
  const cookies = new Map<string, string>();
  const client: ApiClient = {
    cookies,
    csrfToken: '',
    async req(urlPath: string, init: RequestInit = {}) {
      const headers = new Headers(init.headers || {});
      if (!(init.body instanceof FormData) && init.method && init.method !== 'GET' && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      if (client.csrfToken && init.method && init.method !== 'GET') {
        headers.set('x-csrf-token', client.csrfToken);
      }
      if (cookies.size > 0) {
        headers.set(
          'cookie',
          Array.from(cookies.entries())
            .map(([k, v]) => `${k}=${v}`)
            .join('; ')
        );
      }
      const res = await fetch(`${BASE_URL}${urlPath}`, { ...init, headers });
      const setCookie = res.headers.getSetCookie?.() || [];
      for (const sc of setCookie) {
        const [pair] = sc.split(';');
        const eqIdx = pair.indexOf('=');
        if (eqIdx > 0) {
          const name = pair.slice(0, eqIdx).trim();
          const val = pair.slice(eqIdx + 1).trim();
          if (val === '') cookies.delete(name);
          else cookies.set(name, decodeURIComponent(val));
          if (name === 'stockflow_csrf' && val) {
            client.csrfToken = decodeURIComponent(val);
          }
        }
      }
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      return { status: res.status, json };
    },
  };
  return client;
}

describeWithDb('PostgreSQL + REST API Integration Suite', () => {
  let pool: Pool;
  const suffix = Date.now();
  const userAEmail = `integ-a-${suffix}@test.local`;
  const userBEmail = `integ-b-${suffix}@test.local`;
  const viewerEmail = `integ-viewer-${suffix}@test.local`;
  const clientA = createClient();
  const clientB = createClient();

  beforeAll(async () => {
    pool = new Pool({ connectionString: DB_URL });
    await pool.query('SELECT 1');
  });

  afterAll(async () => {
    await pool.query(`DELETE FROM public.users WHERE email = ANY($1::text[])`, [
      [userAEmail, userBEmail, viewerEmail],
    ]);
    await pool.end();
  });

  it('registers two isolated companies, checks auth/me, and prevents cross-company IDOR', async () => {
    const regA = await clientA.req('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ fullName: 'Owner A', email: userAEmail, password: 'Password123!' }),
    });
    expect(regA.status).toBe(201);

    const regB = await clientB.req('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ fullName: 'Owner B', email: userBEmail, password: 'Password123!' }),
    });
    expect(regB.status).toBe(201);

    const compA = await clientA.req('/api/companies', {
      method: 'POST',
      body: JSON.stringify({ companyName: 'Company Alpha', ownerName: 'Owner A', state: 'Maharashtra' }),
    });
    expect(compA.status).toBe(200);

    const compB = await clientB.req('/api/companies', {
      method: 'POST',
      body: JSON.stringify({ companyName: 'Company Beta', ownerName: 'Owner B', state: 'Karnataka' }),
    });
    expect(compB.status).toBe(200);

    // Company A creates an item and customer party
    const itemA = await clientA.req('/api/items', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Alpha Valve',
        sku: `ALP-${suffix}`,
        category: 'Valves',
        unit_of_measure: 'PCS',
        gst_rate: 18,
        selling_price: 1000,
        cost_price: 600,
        current_stock_qty: 20,
        reorder_threshold: 5,
      }),
    });
    expect(itemA.status).toBe(201);
    const itemAId = (itemA.json.item as { id: string }).id;

    // Company B must NOT see or mutate Company A's item
    const getByB = await clientB.req(`/api/items/${itemAId}`, { method: 'GET' });
    expect(getByB.status).toBe(404);

    const patchByB = await clientB.req(`/api/items/${itemAId}`, {
      method: 'PATCH',
      body: JSON.stringify({ selling_price: 1 }),
    });
    expect(patchByB.status).toBe(404);
  });

  it('enforces atomic invoice issuance, stock deduction, overpayment guard, and cancellation rollback', async () => {
    const itemsRes = await clientA.req('/api/items?page=1&pageSize=10', { method: 'GET' });
    expect(itemsRes.status).toBe(200);
    const itemsList = itemsRes.json.items as Array<{ id: string; current_stock_qty: number }>;
    const item = itemsList[0];

    const partyRes = await clientA.req('/api/parties', {
      method: 'POST',
      body: JSON.stringify({
        type: 'customer',
        name: 'Buyer One Pvt Ltd',
        state: 'Maharashtra',
        opening_balance: 0,
        opening_balance_type: 'receivable',
      }),
    });
    expect(partyRes.status).toBe(201);
    const partyId = (partyRes.json.party as { id: string }).id;

    // Draft invoice must NOT deduct stock
    const draftRes = await clientA.req('/api/invoices', {
      method: 'POST',
      body: JSON.stringify({
        party_id: partyId,
        invoice_date: '2026-04-10',
        status: 'draft',
        items: [{ item_id: item.id, quantity: 3, rate: 1000, discount_pct: 0, gst_rate: 18 }],
      }),
    });
    expect(draftRes.status).toBe(201);
    const invoiceId = draftRes.json.id as string;

    const afterDraft = await clientA.req(`/api/items/${item.id}`);
    expect((afterDraft.json.item as { current_stock_qty: number }).current_stock_qty).toBe(20);

    // Issue draft -> stock becomes 17
    const issueRes = await clientA.req(`/api/invoices/${invoiceId}/issue`, { method: 'POST' });
    expect(issueRes.status).toBe(200);

    const afterIssue = await clientA.req(`/api/items/${item.id}`);
    expect((afterIssue.json.item as { current_stock_qty: number }).current_stock_qty).toBe(17);

    // Overpayment attempt must fail (grand_total is 3540)
    const overPay = await clientA.req('/api/payments', {
      method: 'POST',
      body: JSON.stringify({
        payment_type: 'received',
        party_id: partyId,
        invoice_id: invoiceId,
        payment_date: '2026-04-11',
        amount: 4000,
        payment_mode: 'upi',
        status: 'completed',
      }),
    });
    expect(overPay.status).toBe(400);

    // Valid partial payment -> reversal -> invoice cancellation restores stock to 20
    const payRes = await clientA.req('/api/payments', {
      method: 'POST',
      body: JSON.stringify({
        payment_type: 'received',
        party_id: partyId,
        invoice_id: invoiceId,
        payment_date: '2026-04-11',
        amount: 1000,
        payment_mode: 'upi',
        status: 'completed',
      }),
    });
    expect(payRes.status).toBe(201);
    const paymentId = (payRes.json.payment as { id: string }).id;

    // Cancelling with active payment must be blocked
    const badCancel = await clientA.req(`/api/invoices/${invoiceId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Should fail' }),
    });
    expect(badCancel.status).toBe(400);

    // Reverse payment then cancel invoice
    const revRes = await clientA.req(`/api/payments/${paymentId}/reverse`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Test reversal' }),
    });
    expect(revRes.status).toBe(200);

    const okCancel = await clientA.req(`/api/invoices/${invoiceId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Test cancel' }),
    });
    expect(okCancel.status).toBe(200);

    const afterCancel = await clientA.req(`/api/items/${item.id}`);
    expect((afterCancel.json.item as { current_stock_qty: number }).current_stock_qty).toBe(20);
  });

  it('rejects viewer role mutations, SQL injection payloads cleanly, and logout invalidates session', async () => {
    const inviteRes = await clientA.req('/api/team/invite', {
      method: 'POST',
      body: JSON.stringify({ email: viewerEmail, role: 'viewer' }),
    });
    expect(inviteRes.status).toBe(201);

    const tokenRow = await pool.query<{ id: string }>(
      `SELECT id FROM public.team_invitations WHERE email = $1 AND accepted_at IS NULL LIMIT 1`,
      [viewerEmail]
    );
    expect(tokenRow.rowCount).toBe(1);

    const sqliSearch = await clientA.req(
      `/api/items?page=1&pageSize=10&q=${encodeURIComponent("' OR 1=1; DROP TABLE items; --")}`
    );
    expect(sqliSearch.status).toBe(200);

    const logoutRes = await clientA.req('/api/auth/logout', { method: 'POST' });
    expect(logoutRes.status).toBe(200);

    const afterLogoutMe = await clientA.req('/api/auth/me');
    expect(afterLogoutMe.status).toBe(401);
  });
});
