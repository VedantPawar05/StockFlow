import { describe, expect, it } from 'vitest';
import { hasPermission, getAllowedRolesFor } from '@/lib/rbac';
import {
  isValidGSTIN,
  isValidIFSC,
  isValidPAN,
  isValidPhone,
  isValidPincode,
  validateNonNegativeNumber,
  validatePositiveNumber,
} from '@/lib/validation';
import { UserRole } from '@/types/database';

describe('Validation Helpers', () => {
  it('validates Indian GSTIN format', () => {
    expect(isValidGSTIN('27AAACB1234F1Z5')).toBe(true);
    expect(isValidGSTIN('')).toBe(true);
    expect(isValidGSTIN('INVALIDGST')).toBe(false);
    expect(isValidGSTIN('99AAACB1234F1Z5')).toBe(true); // regex check
  });

  it('validates PAN, IFSC, phone, and pincode formats', () => {
    expect(isValidPAN('ABCDE1234F')).toBe(true);
    expect(isValidPAN('12345')).toBe(false);

    expect(isValidIFSC('HDFC0001234')).toBe(true);
    expect(isValidIFSC('HDFC1234')).toBe(false);

    expect(isValidPhone('+91 98220 12345')).toBe(true);
    expect(isValidPhone('123')).toBe(false);

    expect(isValidPincode('400001')).toBe(true);
    expect(isValidPincode('000001')).toBe(false);
  });

  it('validates positive and non-negative numeric quantities', () => {
    expect(validatePositiveNumber(1, 'Qty')).toBeNull();
    expect(validatePositiveNumber(0, 'Qty')).not.toBeNull();
    expect(validatePositiveNumber(NaN, 'Qty')).not.toBeNull();

    expect(validateNonNegativeNumber(0, 'Rate')).toBeNull();
    expect(validateNonNegativeNumber(-1, 'Rate')).not.toBeNull();
  });
});

describe('RBAC Permission Helpers', () => {
  const roles: UserRole[] = ['owner', 'admin', 'accountant', 'inventory_manager', 'viewer'];

  it('allows owner and admin to manage settings and team', () => {
    expect(getAllowedRolesFor('manage_settings')).toEqual(['owner', 'admin']);
    expect(getAllowedRolesFor('manage_team')).toEqual(['owner', 'admin']);
    expect(hasPermission('owner', 'manage_team')).toBe(true);
    expect(hasPermission('admin', 'manage_settings')).toBe(true);
    expect(hasPermission('accountant', 'manage_settings')).toBe(false);
    expect(hasPermission('viewer', 'manage_team')).toBe(false);
  });

  it('isolates inventory permissions from accountants and billing permissions from inventory managers', () => {
    expect(hasPermission('inventory_manager', 'manage_inventory')).toBe(true);
    expect(hasPermission('inventory_manager', 'manage_invoices')).toBe(false);
    expect(hasPermission('accountant', 'manage_invoices')).toBe(true);
    expect(hasPermission('accountant', 'manage_payments')).toBe(true);
    expect(hasPermission('accountant', 'manage_inventory')).toBe(false);
  });

  it('restricts viewer from all write operations', () => {
    const actions = [
      'manage_settings',
      'manage_team',
      'manage_inventory',
      'manage_parties',
      'manage_invoices',
      'manage_payments',
    ] as const;
    for (const action of actions) {
      expect(hasPermission('viewer', action)).toBe(false);
      expect(hasPermission(null, action)).toBe(false);
      expect(roles.filter((r) => hasPermission(r, action)).length).toBeGreaterThan(0);
    }
  });
});
