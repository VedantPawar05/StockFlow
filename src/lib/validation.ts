const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const PINCODE_REGEX = /^[1-9][0-9]{5}$/;

export function isValidGSTIN(gstin: string): boolean {
  const clean = gstin.trim().toUpperCase();
  if (!clean) return true; // optional unless required
  return GSTIN_REGEX.test(clean);
}

export function isValidPAN(pan: string): boolean {
  const clean = pan.trim().toUpperCase();
  if (!clean) return true;
  return PAN_REGEX.test(clean);
}

export function isValidPhone(phone: string): boolean {
  const clean = phone.trim();
  if (!clean) return true;
  const digits = clean.replace(/[\s\-+()]/g, '');
  return digits.length >= 10 && digits.length <= 15 && /^[0-9]+$/.test(digits);
}

export function isValidIFSC(ifsc: string): boolean {
  const clean = ifsc.trim().toUpperCase();
  if (!clean) return true;
  return IFSC_REGEX.test(clean);
}

export function isValidPincode(pin: string): boolean {
  const clean = pin.trim();
  if (!clean) return true;
  return PINCODE_REGEX.test(clean);
}

export function validatePositiveNumber(value: number, label: string): string | null {
  if (!Number.isFinite(value) || value <= 0) {
    return `${label} must be greater than zero.`;
  }
  return null;
}

export function validateNonNegativeNumber(value: number, label: string): string | null {
  if (!Number.isFinite(value) || value < 0) {
    return `${label} cannot be negative.`;
  }
  return null;
}
