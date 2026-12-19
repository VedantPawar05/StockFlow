import { STATE_TIN_CODES, round2 } from '@/lib/gst';
import { isValidGSTIN } from '@/lib/validation';
import { Company, Invoice } from '@/types/database';

/**
 * CBIC Notification No. 12/2024-Central Tax (dated 10-Jul-2024, effective 01-Aug-2024)
 * reduced the B2CL inter-state unregistered invoice threshold from ₹2,50,000 to ₹1,00,000.
 */
export const B2CL_INTERSTATE_THRESHOLD = 100_000;
export const B2CL_PRE_AUG2024_THRESHOLD = 250_000;
export const B2CL_THRESHOLD_EFFECTIVE_DATE = '2024-08-01';

export function getB2clThresholdForDate(isoDate?: string | null): number {
  if (isoDate && isoDate.slice(0, 10) < B2CL_THRESHOLD_EFFECTIVE_DATE) {
    return B2CL_PRE_AUG2024_THRESHOLD;
  }
  return B2CL_INTERSTATE_THRESHOLD;
}

export interface Gstr1RateBreakup {
  gstRate: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
}

export interface Gstr1B2bInvoice {
  invoiceId: string;
  invoiceNumber: string;
  invoiceDate: string;
  customerName: string;
  customerGstin: string;
  placeOfSupply: string;
  posCode: string;
  isInterstate: boolean;
  reverseCharge: 'N';
  invoiceType: 'R';
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  invoiceValue: number;
  rateBreakup: Gstr1RateBreakup[];
}

export interface Gstr1B2clInvoice {
  invoiceId: string;
  invoiceNumber: string;
  invoiceDate: string;
  customerName: string;
  placeOfSupply: string;
  posCode: string;
  taxableValue: number;
  igst: number;
  totalTax: number;
  invoiceValue: number;
  rateBreakup: Gstr1RateBreakup[];
}

export interface Gstr1B2csRow {
  supplyType: 'INTRA' | 'INTER';
  placeOfSupply: string;
  posCode: string;
  gstRate: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  invoiceCount: number;
}

export interface Gstr1HsnRow {
  hsnCode: string;
  description: string;
  uqc: string;
  gstRate: number;
  totalQty: number;
  totalValue: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
}

export interface Gstr1CancelledRow {
  invoiceId: string;
  invoiceNumber: string;
  invoiceDate: string;
  customerName: string;
  customerGstin: string | null;
  invoiceValue: number;
  cancelReason: string | null;
}

export interface Gstr1ValidationIssue {
  code:
    | 'INVALID_SUPPLIER_GSTIN'
    | 'INVALID_BUYER_GSTIN'
    | 'UNKNOWN_POS_STATE'
    | 'INTERSTATE_FLAG_MISMATCH'
    | 'INVOICE_TOTAL_MISMATCH'
    | 'MISSING_HSN_CODE'
    | 'UNKNOWN_UQC'
    | 'ZERO_RATE_SUPPLY';
  severity: 'error' | 'warning' | 'info';
  invoiceNumber?: string;
  message: string;
}

export interface Gstr1JsonValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export interface Gstr1JsonPayload {
  gstin: string;
  fp: string;
  version: string;
  b2b: Array<{
    ctin: string;
    inv: Array<{
      inum: string;
      idt: string;
      val: number;
      pos: string;
      rchrg: 'N';
      inv_typ: 'R';
      itms: Array<{
        num: number;
        itm_det: {
          rt: number;
          txval: number;
          iamt: number;
          camt: number;
          samt: number;
          csamt: 0;
        };
      }>;
    }>;
  }>;
  b2cl: Array<{
    pos: string;
    inv: Array<{
      inum: string;
      idt: string;
      val: number;
      itms: Array<{
        num: number;
        itm_det: {
          rt: number;
          txval: number;
          iamt: number;
          csamt: 0;
        };
      }>;
    }>;
  }>;
  b2cs: Array<{
    sply_ty: 'INTRA' | 'INTER';
    pos: string;
    typ: 'OE';
    rt: number;
    txval: number;
    camt: number;
    samt: number;
    iamt: number;
    csamt: 0;
  }>;
  hsn: {
    data: Array<{
      num: number;
      hsn_sc: string;
      desc: string;
      uqc: string;
      qty: number;
      val: number;
      txval: number;
      iamt: number;
      camt: number;
      samt: number;
      csamt: 0;
      rt: number;
    }>;
  };
  doc_issue: {
    doc_det: Array<{
      doc_num: 1;
      docs: Array<{
        num: number;
        from: string;
        to: string;
        totnum: number;
        cancel: number;
        net_issue: number;
      }>;
    }>;
  };
}

export interface Gstr1Report {
  b2b: Gstr1B2bInvoice[];
  b2cl: Gstr1B2clInvoice[];
  b2cs: Gstr1B2csRow[];
  hsnSummary: Gstr1HsnRow[];
  cancelledInvoices: Gstr1CancelledRow[];
  docSummary: {
    totalIssued: number;
    cancelledCount: number;
    draftExcludedCount: number;
    netIssued: number;
    fromNumber: string;
    toNumber: string;
  };
  warnings: Gstr1ValidationIssue[];
  jsonValidation: Gstr1JsonValidationResult;
  metadata: {
    b2clThreshold: number;
    filingPeriod: string;
    supplierGstin: string;
    creditDebitNotesSupported: false;
    cessSupported: false;
    nilExemptTable8Supported: false;
    unsupportedFeatures: string[];
    limitations: string[];
  };
  
  jsonPayload: Gstr1JsonPayload;
}

/**
 * Official 3-character GSTN Unique Quantity Codes (UQC) accepted in Table 12 JSON.
 */
const UQC_MAP: Record<string, string> = {
  PCS: 'PCS',
  PC: 'PCS',
  PIECE: 'PCS',
  PIECES: 'PCS',
  NOS: 'NOS',
  NO: 'NOS',
  NUM: 'NOS',
  UNIT: 'UNT',
  UNITS: 'UNT',
  UNT: 'UNT',
  MTR: 'MTR',
  METER: 'MTR',
  METERS: 'MTR',
  M: 'MTR',
  KG: 'KGS',
  KGS: 'KGS',
  KILOGRAM: 'KGS',
  KILOGRAMS: 'KGS',
  GM: 'GMS',
  GMS: 'GMS',
  GRAM: 'GMS',
  BOX: 'BOX',
  BOXES: 'BOX',
  SET: 'SET',
  SETS: 'SET',
  LTR: 'LTR',
  LITRE: 'LTR',
  LITRES: 'LTR',
  ML: 'MLT',
  MLT: 'MLT',
  TON: 'TON',
  TONNE: 'TON',
  TONNES: 'TON',
  MT: 'MTS',
  MTS: 'MTS',
  SQM: 'SQM',
  SQF: 'SQF',
  SQFT: 'SQF',
  PAC: 'PAC',
  PACK: 'PAC',
  PKT: 'PAC',
  ROL: 'ROL',
  ROLL: 'ROL',
  DOZ: 'DOZ',
  BAG: 'BAG',
  BAGS: 'BAG',
  DRM: 'DRM',
  DRUM: 'DRM',
  CTN: 'CTN',
  CARTON: 'CTN',
  NA: 'OTH',
  OTH: 'OTH',
};

const VALID_GSTN_UQCS = new Set(Object.values(UQC_MAP));
const STATE_CODE_MAP = new Map<string, string>(
  Object.entries(STATE_TIN_CODES).map(([name, code]) => [name.trim().toLowerCase(), code])
);
const VALID_TIN_CODES = new Set([...Object.values(STATE_TIN_CODES), '97']);

function toGstDate(isoDate: string): string {
  const parts = isoDate.slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

function fromGstDateToIso(gstDate: string): string | null {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(gstDate);
  if (!m) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function getFilingPeriod(dateTo?: string, dateFrom?: string, fallbackDate?: string): string {
  const ref = dateTo || dateFrom || fallbackDate || new Date().toISOString().slice(0, 10);
  const parts = ref.slice(0, 10).split('-');
  if (parts.length >= 2) {
    return `${parts[1]}${parts[0]}`;
  }
  const now = new Date();
  return `${String(now.getMonth() + 1).padStart(2, '0')}${now.getFullYear()}`;
}

function resolvePosCode(
  state?: string | null,
  fallbackCode = '27'
): { code: string; resolved: boolean } {
  const raw = (state || '').trim();
  if (!raw) return { code: fallbackCode, resolved: false };

  const direct = STATE_CODE_MAP.get(raw.toLowerCase());
  if (direct) return { code: direct, resolved: true };

  // Support formatted inputs like "27 — Maharashtra", "27-Maharashtra", or "27"
  const prefixMatch = /^(\d{2})\b/.exec(raw);
  if (prefixMatch && VALID_TIN_CODES.has(prefixMatch[1])) {
    return { code: prefixMatch[1], resolved: true };
  }

  return { code: fallbackCode, resolved: false };
}

function buildRateBreakup(inv: Invoice): Gstr1RateBreakup[] {
  const items = inv.items || [];
  if (items.length === 0) {
    return [
      {
        gstRate: 0,
        taxableValue: round2(Number(inv.subtotal || 0)),
        cgst: round2(Number(inv.cgst_amount || 0)),
        sgst: round2(Number(inv.sgst_amount || 0)),
        igst: round2(Number(inv.igst_amount || 0)),
        totalTax: round2(Number(inv.total_tax || 0)),
      },
    ];
  }

  const byRate = new Map<number, Gstr1RateBreakup>();
  items.forEach((li) => {
    const rt = Number(li.gst_rate ?? 0);
    const prev = byRate.get(rt) || {
      gstRate: rt,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      totalTax: 0,
    };
    prev.taxableValue = round2(prev.taxableValue + Number(li.taxable_amount || 0));
    prev.cgst = round2(prev.cgst + Number(li.cgst_amount || 0));
    prev.sgst = round2(prev.sgst + Number(li.sgst_amount || 0));
    prev.igst = round2(prev.igst + Number(li.igst_amount || 0));
    prev.totalTax = round2(prev.cgst + prev.sgst + prev.igst);
    byRate.set(rt, prev);
  });

  return Array.from(byRate.values()).sort((a, b) => a.gstRate - b.gstRate);
}

/**
 * Validates the generated GSTR-1 JSON against core GSTN schema rules
 * (GSTIN regex, MMYYYY filing period, DD-MM-YYYY dates, 3-char UQCs, numeric HSN,
 * tax mutually exclusivity, sequential item numbers, and Table 13 arithmetic).
 */
export function validateGstr1JsonPayload(payload: Gstr1JsonPayload): Gstr1JsonValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!payload.gstin || !isValidGSTIN(payload.gstin)) {
    errors.push('Supplier GSTIN (gstin) is missing or fails 15-character GSTIN format validation.');
  }
  if (!/^(0[1-9]|1[0-2])\d{4}$/.test(payload.fp)) {
    errors.push(`Filing period (fp="${payload.fp}") must be MMYYYY.`);
  }

  const dateRe = /^\d{2}-\d{2}-\d{4}$/;
  const posRe = /^(0[1-9]|[12]\d|3[0-8]|97)$/;

  for (const group of payload.b2b) {
    if (!isValidGSTIN(group.ctin)) {
      errors.push(`B2B recipient GSTIN "${group.ctin}" is invalid.`);
    }
    for (const inv of group.inv) {
      if (!dateRe.test(inv.idt)) errors.push(`B2B ${inv.inum}: invalid date "${inv.idt}".`);
      if (!posRe.test(inv.pos)) errors.push(`B2B ${inv.inum}: invalid POS "${inv.pos}".`);
      if (!['R', 'DE', 'SEZWP', 'SEZWOP'].includes(inv.inv_typ)) {
        errors.push(`B2B ${inv.inum}: invalid inv_typ "${inv.inv_typ}".`);
      }
      if (!['Y', 'N'].includes(inv.rchrg)) {
        errors.push(`B2B ${inv.inum}: invalid rchrg "${inv.rchrg}".`);
      }
      inv.itms.forEach((it, idx) => {
        if (it.num !== idx + 1) {
          errors.push(`B2B ${inv.inum}: itms[${idx}].num must be ${idx + 1}.`);
        }
        const d = it.itm_det;
        if (d.txval < 0 || d.iamt < 0 || d.camt < 0 || d.samt < 0) {
          errors.push(`B2B ${inv.inum}: negative taxable/tax amount in rate ${d.rt}%.`);
        }
        if (d.iamt > 0 && (d.camt > 0 || d.samt > 0)) {
          errors.push(`B2B ${inv.inum}: IGST cannot be combined with CGST/SGST on item ${it.num}.`);
        }
      });
    }
  }

  for (const group of payload.b2cl) {
    if (!posRe.test(group.pos)) errors.push(`B2CL: invalid POS "${group.pos}".`);
    for (const inv of group.inv) {
      if (!dateRe.test(inv.idt)) errors.push(`B2CL ${inv.inum}: invalid date "${inv.idt}".`);
      const iso = fromGstDateToIso(inv.idt);
      const minB2clVal = getB2clThresholdForDate(iso);
      if (inv.val <= minB2clVal) {
        errors.push(`B2CL ${inv.inum}: invoice value ₹${inv.val} does not exceed threshold ₹${minB2clVal}.`);
      }
      inv.itms.forEach((it, idx) => {
        if (it.num !== idx + 1) errors.push(`B2CL ${inv.inum}: itms[${idx}].num must be ${idx + 1}.`);
        if (it.itm_det.txval < 0 || it.itm_det.iamt < 0) {
          errors.push(`B2CL ${inv.inum}: negative values not permitted.`);
        }
      });
    }
  }

  for (const row of payload.b2cs) {
    if (!posRe.test(row.pos)) errors.push(`B2CS: invalid POS "${row.pos}".`);
    if (row.typ !== 'OE') errors.push(`B2CS: unsupported typ "${row.typ}".`);
    if (row.sply_ty === 'INTRA' && row.iamt > 0) {
      errors.push(`B2CS POS ${row.pos} ${row.rt}%: INTRA row cannot carry IGST.`);
    }
    if (row.sply_ty === 'INTER' && (row.camt > 0 || row.samt > 0)) {
      errors.push(`B2CS POS ${row.pos} ${row.rt}%: INTER row cannot carry CGST/SGST.`);
    }
  }

  payload.hsn.data.forEach((row, idx) => {
    if (row.num !== idx + 1) errors.push(`HSN row ${idx + 1}: sequential num mismatch.`);
    if (!/^\d{4,8}$/.test(row.hsn_sc)) {
      errors.push(`HSN row ${row.num} ("${row.desc}"): invalid hsn_sc "${row.hsn_sc}" (requires 4-8 digits).`);
    }
    if (!VALID_GSTN_UQCS.has(row.uqc)) {
      errors.push(`HSN row ${row.num}: invalid UQC "${row.uqc}".`);
    }
    if (row.iamt > 0 && (row.camt > 0 || row.samt > 0)) {
      errors.push(`HSN row ${row.num}: cannot mix IGST with CGST/SGST.`);
    }
  });

  for (const det of payload.doc_issue.doc_det) {
    for (const d of det.docs) {
      if (!d.from || !d.to) errors.push('Table 13 doc_issue: from/to serial range cannot be blank.');
      if (d.totnum - d.cancel !== d.net_issue) {
        errors.push('Table 13 doc_issue: totnum - cancel must equal net_issue.');
      }
    }
  }

  if (payload.b2b.length === 0 && payload.b2cl.length === 0 && payload.b2cs.length === 0) {
    warnings.push('No taxable outward supplies found in the selected period.');
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Generates GSTR-1 outward supply tables (B2B, B2CL, B2CS, HSN Table 12,
 * Document Summary Table 13) strictly from persisted invoice and line-item totals.
 */
export function buildGstr1Report(
  company: Pick<Company, 'gstin' | 'state'> | null,
  allInvoicesInRange: Invoice[],
  dateFrom?: string,
  dateTo?: string
): Gstr1Report {
  const b2b: Gstr1B2bInvoice[] = [];
  const b2cl: Gstr1B2clInvoice[] = [];
  const cancelledInvoices: Gstr1CancelledRow[] = [];
  const warnings: Gstr1ValidationIssue[] = [];
  const b2csMap = new Map<string, Gstr1B2csRow & { invoiceIds: Set<string> }>();
  const hsnMap = new Map<string, Gstr1HsnRow>();

  const supplierGstin = (company?.gstin || '').trim().toUpperCase();
  if (!supplierGstin || !isValidGSTIN(supplierGstin)) {
    warnings.push({
      code: 'INVALID_SUPPLIER_GSTIN',
      severity: 'error',
      message: supplierGstin
        ? `Company GSTIN "${supplierGstin}" is invalid. Update Company Settings before generating GSTN JSON.`
        : 'Company GSTIN is not configured. Update Company Settings before generating GSTN JSON.',
    });
  }

  const companyPos = resolvePosCode(company?.state, '27');

  let draftExcludedCount = 0;
  let zeroRateMentioned = false;
  const nonDraftNumbers: string[] = [];
  const missingHsnSeen = new Set<string>();
  const unknownUqcSeen = new Set<string>();

  allInvoicesInRange.forEach((inv) => {
    if (inv.status === 'draft') {
      draftExcludedCount += 1;
      return;
    }

    nonDraftNumbers.push(inv.invoice_number);

    if (inv.status === 'cancelled') {
      cancelledInvoices.push({
        invoiceId: inv.id,
        invoiceNumber: inv.invoice_number,
        invoiceDate: inv.invoice_date,
        customerName: inv.party?.name || 'Customer',
        customerGstin: inv.party?.gstin || null,
        invoiceValue: round2(Number(inv.grand_total || 0)),
        cancelReason: inv.cancel_reason || null,
      });
      return;
    }

    const posInput = inv.place_of_supply || inv.party?.state || company?.state || '';
    const posResolved = resolvePosCode(posInput, companyPos.code);
    const posState = posInput.trim() || company?.state || 'Maharashtra';
    const posCode = posResolved.code;

    if (!posResolved.resolved) {
      warnings.push({
        code: 'UNKNOWN_POS_STATE',
        severity: 'warning',
        invoiceNumber: inv.invoice_number,
        message: `Invoice ${inv.invoice_number}: Place of Supply "${posInput || '(blank)'}" could not be mapped to a GST state TIN; defaulted to POS ${posCode}.`,
      });
    }

    if (companyPos.resolved && posResolved.resolved) {
      const expectedInterstate = companyPos.code !== posCode;
      if (Boolean(inv.is_interstate) !== expectedInterstate) {
        warnings.push({
          code: 'INTERSTATE_FLAG_MISMATCH',
          severity: 'warning',
          invoiceNumber: inv.invoice_number,
          message: `Invoice ${inv.invoice_number}: is_interstate=${Boolean(inv.is_interstate)} contradicts supplier state (${companyPos.code}) vs POS (${posCode}).`,
        });
      }
    }

    if (
      (inv.is_interstate && Number(inv.cgst_amount || 0) + Number(inv.sgst_amount || 0) > 0) ||
      (!inv.is_interstate && Number(inv.igst_amount || 0) > 0)
    ) {
      warnings.push({
        code: 'INVOICE_TOTAL_MISMATCH',
        severity: 'error',
        invoiceNumber: inv.invoice_number,
        message: `Invoice ${inv.invoice_number}: tax components mix CGST/SGST with IGST contrary to supply type.`,
      });
    }

    const buyerGstin = (inv.party?.gstin || '').trim().toUpperCase();
    const isB2b = buyerGstin.length === 15 && isValidGSTIN(buyerGstin);
    if (buyerGstin.length > 0 && !isB2b) {
      warnings.push({
        code: 'INVALID_BUYER_GSTIN',
        severity: 'error',
        invoiceNumber: inv.invoice_number,
        message: `Invoice ${inv.invoice_number} (${inv.party?.name || 'Customer'}): invalid buyer GSTIN "${buyerGstin}" — classified as unregistered B2C instead of B2B.`,
      });
    }

    const breakup = buildRateBreakup(inv);
    if (breakup.some((b) => b.gstRate === 0) && !zeroRateMentioned) {
      zeroRateMentioned = true;
      warnings.push({
        code: 'ZERO_RATE_SUPPLY',
        severity: 'info',
        message:
          'One or more invoices include 0% GST items. StockFlow reports 0%-rated items under the 0% slab and does not separate Exempt/Nil-Rated/Non-GST into GSTR-1 Table 8.',
      });
    }

    const b2clThreshold = getB2clThresholdForDate(inv.invoice_date);

    if (isB2b) {
      b2b.push({
        invoiceId: inv.id,
        invoiceNumber: inv.invoice_number,
        invoiceDate: inv.invoice_date,
        customerName: inv.party?.name || 'Registered Buyer',
        customerGstin: buyerGstin,
        placeOfSupply: posState,
        posCode,
        isInterstate: Boolean(inv.is_interstate),
        reverseCharge: 'N',
        invoiceType: 'R',
        taxableValue: round2(Number(inv.subtotal || 0)),
        cgst: round2(Number(inv.cgst_amount || 0)),
        sgst: round2(Number(inv.sgst_amount || 0)),
        igst: round2(Number(inv.igst_amount || 0)),
        totalTax: round2(Number(inv.total_tax || 0)),
        invoiceValue: round2(Number(inv.grand_total || 0)),
        rateBreakup: breakup,
      });
    } else if (inv.is_interstate && Number(inv.grand_total || 0) > b2clThreshold) {
      b2cl.push({
        invoiceId: inv.id,
        invoiceNumber: inv.invoice_number,
        invoiceDate: inv.invoice_date,
        customerName: inv.party?.name || 'Unregistered Buyer',
        placeOfSupply: posState,
        posCode,
        taxableValue: round2(Number(inv.subtotal || 0)),
        igst: round2(Number(inv.igst_amount || 0)),
        totalTax: round2(Number(inv.total_tax || 0)),
        invoiceValue: round2(Number(inv.grand_total || 0)),
        rateBreakup: breakup,
      });
    } else {
      const supplyType: 'INTRA' | 'INTER' = inv.is_interstate ? 'INTER' : 'INTRA';
      breakup.forEach((rb) => {
        const key = `${supplyType}|${posCode}|${rb.gstRate}`;
        const prev = b2csMap.get(key) || {
          supplyType,
          placeOfSupply: posState,
          posCode,
          gstRate: rb.gstRate,
          taxableValue: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalTax: 0,
          invoiceCount: 0,
          invoiceIds: new Set<string>(),
        };
        prev.taxableValue = round2(prev.taxableValue + rb.taxableValue);
        prev.cgst = round2(prev.cgst + rb.cgst);
        prev.sgst = round2(prev.sgst + rb.sgst);
        prev.igst = round2(prev.igst + rb.igst);
        prev.totalTax = round2(prev.cgst + prev.sgst + prev.igst);
        prev.invoiceIds.add(inv.id);
        prev.invoiceCount = prev.invoiceIds.size;
        b2csMap.set(key, prev);
      });
    }

    (inv.items || []).forEach((li) => {
      const rawHsn = (li.hsn_code || '').trim();
      const hsn = rawHsn || 'UNCLASSIFIED';
      if (!/^\d{4,8}$/.test(rawHsn)) {
        const warnKey = `${inv.invoice_number}:${li.item_name}`;
        if (!missingHsnSeen.has(warnKey)) {
          missingHsnSeen.add(warnKey);
          warnings.push({
            code: 'MISSING_HSN_CODE',
            severity: 'error',
            invoiceNumber: inv.invoice_number,
            message: rawHsn
              ? `Invoice ${inv.invoice_number} ("${li.item_name}"): HSN/SAC "${rawHsn}" must be 4, 6, or 8 numeric digits for Table 12.`
              : `Invoice ${inv.invoice_number} ("${li.item_name}"): missing HSN/SAC code for Table 12.`,
          });
        }
      }

      const unitRaw = (li.unit || 'PCS').trim().toUpperCase();
      const mappedUqc = UQC_MAP[unitRaw];
      const uqc = mappedUqc || 'OTH';
      if (!mappedUqc && !unknownUqcSeen.has(unitRaw)) {
        unknownUqcSeen.add(unitRaw);
        warnings.push({
          code: 'UNKNOWN_UQC',
          severity: 'warning',
          invoiceNumber: inv.invoice_number,
          message: `Unit "${li.unit}" does not match standard GSTN UQCs; mapped to "OTH" in JSON export.`,
        });
      }

      const gstRate = Number(li.gst_rate ?? 0);
      const key = `${hsn}|${uqc}|${gstRate}`;

      const prev = hsnMap.get(key) || {
        hsnCode: hsn,
        description: li.item_name,
        uqc,
        gstRate,
        totalQty: 0,
        totalValue: 0,
        taxableValue: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        totalTax: 0,
      };
      prev.totalQty = round2(prev.totalQty + Number(li.quantity || 0));
      prev.totalValue = round2(prev.totalValue + Number(li.total_amount || 0));
      prev.taxableValue = round2(prev.taxableValue + Number(li.taxable_amount || 0));
      prev.cgst = round2(prev.cgst + Number(li.cgst_amount || 0));
      prev.sgst = round2(prev.sgst + Number(li.sgst_amount || 0));
      prev.igst = round2(prev.igst + Number(li.igst_amount || 0));
      prev.totalTax = round2(prev.cgst + prev.sgst + prev.igst);
      hsnMap.set(key, prev);
    });
  });

  const b2cs: Gstr1B2csRow[] = Array.from(b2csMap.values())
    .map((entry) => ({
      supplyType: entry.supplyType,
      placeOfSupply: entry.placeOfSupply,
      posCode: entry.posCode,
      gstRate: entry.gstRate,
      taxableValue: entry.taxableValue,
      cgst: entry.cgst,
      sgst: entry.sgst,
      igst: entry.igst,
      totalTax: entry.totalTax,
      invoiceCount: entry.invoiceCount,
    }))
    .sort((a, b) => a.posCode.localeCompare(b.posCode) || b.gstRate - a.gstRate);

  const hsnSummary = Array.from(hsnMap.values()).sort(
    (a, b) => a.hsnCode.localeCompare(b.hsnCode) || b.gstRate - a.gstRate
  );

  const sortedNumbers = [...nonDraftNumbers].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true })
  );
  const totalIssued = nonDraftNumbers.length;
  const cancelledCount = cancelledInvoices.length;
  const docSummary = {
    totalIssued,
    cancelledCount,
    draftExcludedCount,
    netIssued: Math.max(0, totalIssued - cancelledCount),
    fromNumber: sortedNumbers[0] || '',
    toNumber: sortedNumbers[sortedNumbers.length - 1] || '',
  };

  const b2bByGstin = new Map<string, Gstr1B2bInvoice[]>();
  b2b.forEach((inv) => {
    const list = b2bByGstin.get(inv.customerGstin) || [];
    list.push(inv);
    b2bByGstin.set(inv.customerGstin, list);
  });

  const b2clByPos = new Map<string, Gstr1B2clInvoice[]>();
  b2cl.forEach((inv) => {
    const list = b2clByPos.get(inv.posCode) || [];
    list.push(inv);
    b2clByPos.set(inv.posCode, list);
  });

  const refInvoiceDate = allInvoicesInRange.find((i) => i.status !== 'draft')?.invoice_date;
  const filingPeriod = getFilingPeriod(dateTo, dateFrom, refInvoiceDate);
  const activeThreshold = getB2clThresholdForDate(dateTo || dateFrom || refInvoiceDate);

  const jsonPayload: Gstr1JsonPayload = {
    gstin: supplierGstin,
    fp: filingPeriod,
    version: 'GST3.1.2',
    b2b: Array.from(b2bByGstin.entries()).map(([ctin, invs]) => ({
      ctin,
      inv: invs.map((inv) => ({
        inum: inv.invoiceNumber,
        idt: toGstDate(inv.invoiceDate),
        val: inv.invoiceValue,
        pos: inv.posCode,
        rchrg: 'N',
        inv_typ: 'R',
        itms: inv.rateBreakup.map((rb, idx) => ({
          num: idx + 1,
          itm_det: {
            rt: rb.gstRate,
            txval: rb.taxableValue,
            iamt: rb.igst,
            camt: rb.cgst,
            samt: rb.sgst,
            csamt: 0,
          },
        })),
      })),
    })),
    b2cl: Array.from(b2clByPos.entries()).map(([pos, invs]) => ({
      pos,
      inv: invs.map((inv) => ({
        inum: inv.invoiceNumber,
        idt: toGstDate(inv.invoiceDate),
        val: inv.invoiceValue,
        itms: inv.rateBreakup.map((rb, idx) => ({
          num: idx + 1,
          itm_det: {
            rt: rb.gstRate,
            txval: rb.taxableValue,
            iamt: rb.igst,
            csamt: 0,
          },
        })),
      })),
    })),
    b2cs: b2cs.map((row) => ({
      sply_ty: row.supplyType,
      pos: row.posCode,
      typ: 'OE',
      rt: row.gstRate,
      txval: row.taxableValue,
      camt: row.cgst,
      samt: row.sgst,
      iamt: row.igst,
      csamt: 0,
    })),
    hsn: {
      data: hsnSummary.map((row, idx) => ({
        num: idx + 1,
        hsn_sc: row.hsnCode,
        desc: row.description.slice(0, 30),
        uqc: row.uqc,
        qty: row.totalQty,
        val: row.totalValue,
        txval: row.taxableValue,
        iamt: row.igst,
        camt: row.cgst,
        samt: row.sgst,
        csamt: 0,
        rt: row.gstRate,
      })),
    },
    doc_issue: {
      doc_det:
        docSummary.totalIssued > 0
          ? [
              {
                doc_num: 1,
                docs: [
                  {
                    num: 1,
                    from: docSummary.fromNumber,
                    to: docSummary.toNumber,
                    totnum: docSummary.totalIssued,
                    cancel: docSummary.cancelledCount,
                    net_issue: docSummary.netIssued,
                  },
                ],
              },
            ]
          : [],
    },
  };

  const jsonValidation = validateGstr1JsonPayload(jsonPayload);

  return {
    b2b,
    b2cl,
    b2cs,
    hsnSummary,
    cancelledInvoices,
    docSummary,
    warnings,
    jsonValidation,
    metadata: {
      b2clThreshold: activeThreshold,
      filingPeriod,
      supplierGstin,
      creditDebitNotesSupported: false,
      cessSupported: false,
      nilExemptTable8Supported: false,
      unsupportedFeatures: [
        'Credit & Debit Notes (Table 9B — CDNR / CDNUR)',
        'GST Compensation Cess (csamt is always exported as 0)',
        'Nil-Rated / Exempt / Non-GST Segregation (Table 8)',
        'Prior-Period Amendments (B2BA / B2CLA / B2CSA)',
      ],
      limitations: [
        `B2CL applies ₹1,00,000 threshold from 01-Aug-2024 onwards (CBIC Notification No. 12/2024-CT, dated 10-Jul-2024) and ₹2,50,000 for prior invoice dates.`,
        'Credit/Debit Notes (CDNR/CDNUR) and Compensation Cess are unsupported in the current database schema; cancelled invoices void tax liability and are tracked in Table 13 Document Summary.',
        'Validate the exported JSON inside the official GST Offline Tool before portal upload.',
      ],
    },
    jsonPayload,
  };
}
