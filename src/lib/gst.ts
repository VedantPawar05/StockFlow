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

export const GST_RATES = [0, 5, 12, 18, 28] as const;

export function isInterstate(supplierState: string, customerState: string): boolean {
  if (!supplierState || !customerState) return false;
  return supplierState.trim().toLowerCase() !== customerState.trim().toLowerCase();
}

export interface TaxCalculationResult {
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalTax: number;
  totalAmount: number;
}

export function calculateLineTaxes(
  quantity: number,
  rate: number,
  gstRate: number,
  interstate: boolean
): TaxCalculationResult {
  const taxableAmount = Math.round((quantity * rate) * 100) / 100;
  
  if (interstate) {
    const igstAmount = Math.round(((taxableAmount * gstRate) / 100) * 100) / 100;
    const totalTax = igstAmount;
    const totalAmount = Math.round((taxableAmount + totalTax) * 100) / 100;
    return {
      taxableAmount,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount,
      totalTax,
      totalAmount,
    };
  } else {
    // Split GST equally into CGST and SGST
    const halfRate = gstRate / 2;
    const cgstAmount = Math.round(((taxableAmount * halfRate) / 100) * 100) / 100;
    const sgstAmount = Math.round(((taxableAmount * halfRate) / 100) * 100) / 100;
    const totalTax = Math.round((cgstAmount + sgstAmount) * 100) / 100;
    const totalAmount = Math.round((taxableAmount + totalTax) * 100) / 100;
    return {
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
    minimumFractionDigits: 2,
  }).format(amount);
}

// Convert numbers to Indian Rupees in words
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

  const integerPart = Math.floor(num);
  const decimalPart = Math.round((num - integerPart) * 100);

  let crore = Math.floor(integerPart / 10000000);
  let lakh = Math.floor((integerPart % 10000000) / 100000);
  let thousand = Math.floor((integerPart % 100000) / 1000);
  let hundreds = integerPart % 1000;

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
