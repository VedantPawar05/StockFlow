import { describe, expect, it } from 'vitest';
import {
  calculateLineTaxes,
  formatCurrency,
  formatCurrencyExact,
  getStateWithCode,
  isInterstate,
  numberToWordsINR,
  round2,
} from '@/lib/gst';

describe('GST & Currency Calculations', () => {
  it('rounds floating-point currency cleanly to 2 decimal places', () => {
    expect(round2(10.005)).toBe(10.01);
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(round2(123.454)).toBe(123.45);
  });

  it('detects intrastate vs interstate supply case-insensitively', () => {
    expect(isInterstate('Maharashtra', 'Maharashtra')).toBe(false);
    expect(isInterstate(' maharashtra ', 'MAHARASHTRA')).toBe(false);
    expect(isInterstate('Maharashtra', 'Karnataka')).toBe(true);
    expect(isInterstate('', 'Karnataka')).toBe(false);
  });

  it('computes intrastate tax-exclusive line totals with CGST + SGST split', () => {
    const res = calculateLineTaxes(2, 1000, 18, false, 0, true);
    expect(res.grossAmount).toBe(2000);
    expect(res.discountAmount).toBe(0);
    expect(res.taxableAmount).toBe(2000);
    expect(res.cgstAmount).toBe(180);
    expect(res.sgstAmount).toBe(180);
    expect(res.igstAmount).toBe(0);
    expect(res.totalTax).toBe(360);
    expect(res.totalAmount).toBe(2360);
  });

  it('computes interstate tax-exclusive line totals with IGST and discount', () => {
    const res = calculateLineTaxes(5, 400, 12, true, 10, true);
    expect(res.grossAmount).toBe(2000);
    expect(res.discountAmount).toBe(200);
    expect(res.taxableAmount).toBe(1800);
    expect(res.cgstAmount).toBe(0);
    expect(res.sgstAmount).toBe(0);
    expect(res.igstAmount).toBe(216);
    expect(res.totalTax).toBe(216);
    expect(res.totalAmount).toBe(2016);
  });

  it('computes tax-inclusive line totals without inflating grand total', () => {
    const res = calculateLineTaxes(1, 1180, 18, true, 0, false);
    expect(res.taxableAmount).toBe(1000);
    expect(res.igstAmount).toBe(180);
    expect(res.totalTax).toBe(180);
    expect(res.totalAmount).toBe(1180);
  });

  it('handles tax-inclusive intrastate GST with discount and decimal quantities', () => {
    const res = calculateLineTaxes(2.5, 472, 18, false, 10, false);
    // gross = 1180, net inclusive = 1062 => taxable = 1062 / 1.18 = 900, CGST = 81, SGST = 81
    expect(res.grossAmount).toBe(1180);
    expect(res.discountAmount).toBe(118);
    expect(res.taxableAmount).toBe(900);
    expect(res.cgstAmount).toBe(81);
    expect(res.sgstAmount).toBe(81);
    expect(res.totalTax).toBe(162);
    expect(res.totalAmount).toBe(1062);
  });

  it('handles 0% GST rate cleanly in both tax-exclusive and tax-inclusive modes', () => {
    const ex = calculateLineTaxes(3, 500, 0, false, 0, true);
    const inc = calculateLineTaxes(3, 500, 0, true, 0, false);
    expect(ex.totalTax).toBe(0);
    expect(ex.totalAmount).toBe(1500);
    expect(inc.totalTax).toBe(0);
    expect(inc.totalAmount).toBe(1500);
  });

  it('formats INR currency, TIN state labels, and Indian words properly', () => {
    expect(formatCurrency(125000)).toContain('1,25,000');
    expect(formatCurrencyExact(100)).toContain('100.00');
    expect(getStateWithCode('Maharashtra')).toBe('27 — Maharashtra');
    expect(numberToWordsINR(0)).toBe('Zero Rupees Only');
    expect(numberToWordsINR(1050.5)).toBe('One Thousand Fifty Rupees and Fifty Paise Only');
  });
});
