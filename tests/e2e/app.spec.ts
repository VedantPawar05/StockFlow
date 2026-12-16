import { expect, test } from '@playwright/test';

const HAS_DB = Boolean(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL);

test.describe('StockFlow End-to-End Workflows', () => {
  test.skip(!HAS_DB, 'Blocked: DATABASE_URL / TEST_DATABASE_URL is not configured for live PostgreSQL.');

  test('Authentication: invalid login blocked, registration & workspace onboarding, logout locks routes', async ({
    page,
  }) => {
    const unique = Date.now();
    const email = `e2e-owner-${unique}@stockflow.test`;

    await page.goto('/login');
    await page.fill('#login-email', email);
    await page.fill('#login-password', 'WrongPass123!');
    await page.click('button[type="submit"]');
    await expect(page.locator('text=/Invalid email or password/i')).toBeVisible();

    await page.getByRole('button', { name: 'Create Account' }).click();
    await page.fill('#login-fullname', 'E2E Owner');
    await page.fill('#login-email', email);
    await page.fill('#login-password', 'StrongPass123!');
    await page.fill('#login-confirm-password', 'StrongPass123!');
    await page.click('button[type="submit"]');

    // Onboarding wizard
    await expect(page.locator('text=/Complete Company Setup/i')).toBeVisible({ timeout: 15_000 });
    await page.fill('input[placeholder*="Apex"]', 'E2E Steels Pvt Ltd');
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/\/dashboard/);

    // Inventory creation & stock movement
    await page.goto('/items');
    await page.getByRole('button', { name: 'Add Item' }).click();
    await page.fill('input[placeholder*="Stainless"]', 'MS Channel 100mm');
    await page.getByRole('button', { name: /Save Item/i }).click();
    await expect(page.locator('text=MS Channel 100mm')).toBeVisible();

    await page.getByRole('button', { name: 'Stock In' }).first().click();
    await page.getByRole('button', { name: 'Confirm Stock In' }).click();

    // Party creation & Invoice + PDF trigger + Overpayment check
    await page.goto('/parties');
    await page.getByRole('button', { name: /\+ Add Party/i }).click();
    await page.fill('input[placeholder*="Bharat"]', 'Metro Fabricators');
    await page.getByRole('button', { name: /Save Party/i }).click();
    await expect(page.locator('text=Metro Fabricators')).toBeVisible();

    await page.goto('/invoices?tab=create');
    await page.getByRole('button', { name: /Save and Generate Invoice/i }).click();
    await expect(page.locator('text=Tax Invoice')).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Download PDF/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i);

    // Payments + Overpayment Guard
    await page.goto('/payments?action=record');
    await page.fill('input[type="number"]', '9999999');
    await page.getByRole('button', { name: /Confirm Payment|Save Payment|Record Payment/i }).click();
    await expect(page.locator('text=/exceeds remaining invoice balance/i')).toBeVisible();

    // Logout & verify protected route bounces back to /login
    await page.goto('/settings?tab=security');
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/login/);

    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });
});
