export const INDIAN_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Puducherry",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Andaman and Nicobar Islands",
  "Lakshadweep"
] as const;

export const STATE_TIN_CODES: Record<string, string> = {
  "Jammu and Kashmir": "01",
  "Himachal Pradesh": "02",
  "Punjab": "03",
  "Chandigarh": "04",
  "Uttarakhand": "05",
  "Haryana": "06",
  "Delhi": "07",
  "Rajasthan": "08",
  "Uttar Pradesh": "09",
  "Bihar": "10",
  "Sikkim": "11",
  "Arunachal Pradesh": "12",
  "Nagaland": "13",
  "Manipur": "14",
  "Mizoram": "15",
  "Tripura": "16",
  "Meghalaya": "17",
  "Assam": "18",
  "West Bengal": "19",
  "Jharkhand": "20",
  "Odisha": "21",
  "Chhattisgarh": "22",
  "Madhya Pradesh": "23",
  "Gujarat": "24",
  "Dadra and Nagar Haveli and Daman and Diu": "26",
  "Maharashtra": "27",
  "Andhra Pradesh": "37",
  "Karnataka": "29",
  "Goa": "30",
  "Lakshadweep": "31",
  "Kerala": "32",
  "Tamil Nadu": "33",
  "Puducherry": "34",
  "Andaman and Nicobar Islands": "35",
  "Telangana": "36",
  "Ladakh": "38",
};

export function getStateWithCode(state: string): string {
  const code = STATE_TIN_CODES[state];
  return code ? `${code} — ${state}` : state;
}

export const GST_RATES = [0, 5, 12, 18, 28] as const;

export function isInterstate(supplierState: string, customerState: string): boolean {
  if (!supplierState || !customerState) return false;
  return supplierState.trim().toLowerCase() !== customerState.trim().toLowerCase();
}

export interface TaxCalculationResult {
  grossAmount: number;
  discountAmount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalTax: number;
  totalAmount: number;
}

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function calculateLineTaxes(
  quantity: number,
  rate: number,
  gstRate: number,
  interstate: boolean,
  discountPct: number = 0,
  taxExclusive: boolean = true
): TaxCalculationResult {
  const grossAmount = round2(quantity * rate);
  const clampedDisc = Math.min(100, Math.max(0, discountPct || 0));
  const discountAmount = round2((grossAmount * clampedDisc) / 100);

  if (!taxExclusive) {
    const netInclusive = round2(grossAmount - discountAmount);
    const taxableAmount =
      gstRate > 0 ? round2(netInclusive / (1 + gstRate / 100)) : netInclusive;
    const totalTax = round2(netInclusive - taxableAmount);

    if (interstate) {
      return {
        grossAmount,
        discountAmount,
        taxableAmount,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: totalTax,
        totalTax,
        totalAmount: netInclusive,
      };
    }

    const cgstAmount = round2(totalTax / 2);
    const sgstAmount = round2(totalTax - cgstAmount);
    return {
      grossAmount,
      discountAmount,
      taxableAmount,
      cgstAmount,
      sgstAmount,
      igstAmount: 0,
      totalTax: round2(cgstAmount + sgstAmount),
      totalAmount: netInclusive,
    };
  }

  const taxableAmount = round2(grossAmount - discountAmount);

  if (interstate) {
    const igstAmount = round2((taxableAmount * gstRate) / 100);
    const totalTax = igstAmount;
    const totalAmount = round2(taxableAmount + totalTax);
    return {
      grossAmount,
      discountAmount,
      taxableAmount,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount,
      totalTax,
      totalAmount,
    };
  } else {
    const halfRate = gstRate / 2;
    const cgstAmount = round2((taxableAmount * halfRate) / 100);
    const sgstAmount = round2((taxableAmount * halfRate) / 100);
    const totalTax = round2(cgstAmount + sgstAmount);
    const totalAmount = round2(taxableAmount + totalTax);
    return {
      grossAmount,
      discountAmount,
      taxableAmount,
      cgstAmount,
      sgstAmount,
      igstAmount: 0,
      totalTax,
      totalAmount,
    };
  }
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(amount);
}

export function formatCurrencyExact(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  }).format(amount);
}

export function numberToWordsINR(num: number): string {
  if (num === 0) return "Zero Rupees Only";

  const a = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function convertTwoDigits(n: number): string {
    if (n === 0) return '';
    if (n < 20) return a[n];
    const tens = b[Math.floor(n / 10)];
    const units = n % 10 !== 0 ? ' ' + a[n % 10] : '';
    return tens + units;
  }

  function convertThreeDigits(n: number): string {
    const hundred = Math.floor(n / 100);
    const rest = n % 100;
    let str = '';
    if (hundred > 0) {
      str += a[hundred] + ' Hundred';
      if (rest > 0) str += ' and ';
    }
    str += convertTwoDigits(rest);
    return str.trim();
  }

  const absNum = Math.abs(num);
  const integerPart = Math.floor(absNum);
  const decimalPart = Math.round((absNum - integerPart) * 100);

  const crore = Math.floor(integerPart / 10000000);
  const lakh = Math.floor((integerPart % 10000000) / 100000);
  const thousand = Math.floor((integerPart % 100000) / 1000);
  const hundreds = integerPart % 1000;

  let words = '';
  if (crore > 0) words += convertThreeDigits(crore) + ' Crore ';
  if (lakh > 0) words += convertThreeDigits(lakh) + ' Lakh ';
  if (thousand > 0) words += convertThreeDigits(thousand) + ' Thousand ';
  if (hundreds > 0) words += convertThreeDigits(hundreds) + ' ';

  words = words.trim() + ' Rupees';

  if (decimalPart > 0) {
    words += ' and ' + convertTwoDigits(decimalPart) + ' Paise';
  }

  return words + ' Only';
}
