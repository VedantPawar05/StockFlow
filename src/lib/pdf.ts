import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Invoice, CompanySettings, Company, Payment, Party, LedgerEntry } from '@/types/database';
import { numberToWordsINR, getStateWithCode } from './gst';

function formatInrForPdf(amount: number): string {
  return `INR ${Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

async function rasterizeSvgToPng(svgDataUrl: string): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 160;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, 160, 160);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = svgDataUrl;
  });
}

export async function preloadLogoDataUrl(logoUrl?: string | null): Promise<string | null> {
  if (!logoUrl) return null;
  let dataUrl: string | null = null;

  if (logoUrl.startsWith('data:image/')) {
    dataUrl = logoUrl;
  } else if (logoUrl.startsWith('/api/files/')) {
    try {
      const res = await fetch(logoUrl, { credentials: 'include' });
      if (!res.ok) return null;
      const blob = await res.blob();
      dataUrl = await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  }

  if (!dataUrl) return null;
  if (dataUrl.startsWith('data:image/svg+xml')) {
    return rasterizeSvgToPng(dataUrl);
  }
  return dataUrl;
}

export async function downloadInvoicePDF(
  invoice: Invoice,
  company: Company | CompanySettings,
  settings?: CompanySettings | null
) {
  const rawLogo = 'logo_url' in company ? company.logo_url : settings?.logo_url;
  const resolvedLogo = await preloadLogoDataUrl(rawLogo);
  const patchedCompany =
    'logo_url' in company ? { ...company, logo_url: resolvedLogo } : company;
  const patchedSettings = settings ? { ...settings, logo_url: resolvedLogo } : settings;
  generateInvoicePDF(invoice, patchedCompany, patchedSettings);
}

export function generateInvoicePDF(
  invoice: Invoice,
  company: Company | CompanySettings,
  settings?: CompanySettings | null
) {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const companyName = 'name' in company ? company.name : company.company_name || 'Company';
  const logoUrl = 'logo_url' in company ? company.logo_url : settings?.logo_url;
  const showLogo = settings?.show_logo ?? true;
  const showSignature = settings?.show_signature ?? true;

  // Header Banner (#6C1605 StockFlow primary)
  doc.setFillColor(108, 22, 5);
  doc.rect(0, 0, pageWidth, 30, 'F');

  let textStartX = margin;
  if (
    showLogo &&
    logoUrl &&
    logoUrl.startsWith('data:image/') &&
    !logoUrl.startsWith('data:image/svg+xml')
  ) {
    try {
      const format =
        logoUrl.includes('image/jpeg') || logoUrl.includes('image/jpg')
          ? 'JPEG'
          : logoUrl.includes('image/webp')
          ? 'WEBP'
          : 'PNG';
      doc.addImage(logoUrl, format, margin, 5, 18, 18);
      textStartX = margin + 22;
    } catch {
      textStartX = margin;
    }
  }

  const maxHeaderTextWidth = pageWidth - margin - 46 - textStartX;
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  const titleLines = doc.splitTextToSize(companyName.toUpperCase(), Math.max(60, maxHeaderTextWidth));
  doc.text(titleLines[0] || companyName.toUpperCase(), textStartX, 12);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(255, 226, 220);
  doc.text(
    `GSTIN: ${company.gstin || 'UNREGISTERED'}  |  State: ${getStateWithCode(company.state)}`,
    textStartX,
    18
  );
  const addressLine = `${company.address || ''}${company.city ? ', ' + company.city : ''} ${company.pincode || ''}  |  Ph: ${company.phone || '-'}`;
  const trimmedAddress = doc.splitTextToSize(addressLine, Math.max(60, maxHeaderTextWidth))[0] || '';
  doc.text(trimmedAddress, textStartX, 23.5);

  // TAX INVOICE badge
  doc.setFillColor(21, 106, 94);
  doc.roundedRect(pageWidth - margin - 42, 8, 42, 12, 1.5, 1.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(
    invoice.status === 'draft'
      ? 'DRAFT INVOICE'
      : invoice.status === 'cancelled'
      ? 'CANCELLED'
      : 'TAX INVOICE',
    pageWidth - margin - 21,
    15.5,
    { align: 'center' }
  );

  // Billed To & Invoice Metadata
  let yPos = 38;
  doc.setTextColor(26, 28, 26);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.text('BILLED TO (BUYER):', margin, yPos);

  doc.setFontSize(11);
  const buyerNameLines = doc.splitTextToSize(invoice.party?.name || 'Customer Name', 95);
  doc.text(buyerNameLines, margin, yPos + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(87, 66, 61);

  let buyerY = yPos + 5.5 + buyerNameLines.length * 4.8;
  if (invoice.party?.address) {
    const addrLines = doc.splitTextToSize(invoice.party.address, 95);
    doc.text(addrLines, margin, buyerY);
    buyerY += addrLines.length * 4.2;
  }
  if (invoice.party?.city || invoice.party?.state) {
    const cityStateLines = doc.splitTextToSize(
      `${invoice.party?.city || ''}${invoice.party?.pincode ? ' - ' + invoice.party.pincode : ''}, ${invoice.party?.state || ''}`,
      95
    );
    doc.text(cityStateLines, margin, buyerY);
    buyerY += cityStateLines.length * 4.5;
  }
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(26, 28, 26);
  doc.text(`GSTIN: ${invoice.party?.gstin || 'URP / Unregistered'}`, margin, buyerY);
  buyerY += 4.5;
  doc.setFont('helvetica', 'normal');
  if (invoice.party?.phone) {
    doc.text(`Contact: ${invoice.party.phone}`, margin, buyerY);
    buyerY += 4.5;
  }

  // Right Box: Invoice Metadata
  const rightBoxWidth = 78;
  const rightColX = pageWidth - margin - rightBoxWidth + 4;
  const placeText = getStateWithCode(invoice.place_of_supply);
  const placeLines = doc.splitTextToSize(placeText, 44);
  const rightBoxHeight = 30 + Math.max(1, placeLines.length) * 4;

  doc.setFillColor(244, 243, 240);
  doc.setDrawColor(227, 226, 223);
  doc.roundedRect(rightColX - 4, yPos - 3, rightBoxWidth, rightBoxHeight, 1.5, 1.5, 'FD');

  doc.setFontSize(8.5);
  doc.setTextColor(26, 28, 26);
  doc.setFont('helvetica', 'bold');
  doc.text('Invoice No:', rightColX, yPos + 3);
  doc.setTextColor(108, 22, 5);
  doc.text(invoice.invoice_number, pageWidth - margin - 2, yPos + 3, { align: 'right' });

  doc.setTextColor(26, 28, 26);
  doc.setFont('helvetica', 'normal');
  doc.text('Invoice Date:', rightColX, yPos + 9);
  doc.text(invoice.invoice_date, pageWidth - margin - 2, yPos + 9, { align: 'right' });

  doc.text('Due Date:', rightColX, yPos + 15);
  doc.text(invoice.due_date || 'On Receipt', pageWidth - margin - 2, yPos + 15, { align: 'right' });

  doc.text('Place of Supply:', rightColX, yPos + 21);
  doc.text(placeLines, pageWidth - margin - 2, yPos + 21, { align: 'right' });

  const taxNatureY = yPos + 21 + Math.max(1, placeLines.length) * 4.5 + 1;
  doc.text('Tax Nature:', rightColX, taxNatureY);
  doc.text(
    invoice.is_interstate ? 'Inter-State (IGST)' : 'Intra-State (CGST+SGST)',
    pageWidth - margin - 2,
    taxNatureY,
    { align: 'right' }
  );

  yPos = Math.max(buyerY + 6, yPos + rightBoxHeight + 4);

  const hasDiscount = (invoice.discount_total || 0) > 0;
  const tableColumns = invoice.is_interstate
    ? hasDiscount
      ? ['#', 'Item Description', 'HSN', 'Qty', 'Rate', 'Disc', 'Taxable', 'IGST', 'Total']
      : ['#', 'Item Description', 'HSN', 'Qty', 'Rate', 'Taxable', 'IGST', 'Total']
    : hasDiscount
    ? ['#', 'Item Description', 'HSN', 'Qty', 'Rate', 'Disc', 'Taxable', 'CGST', 'SGST', 'Total']
    : ['#', 'Item Description', 'HSN', 'Qty', 'Rate', 'Taxable', 'CGST', 'SGST', 'Total'];

  const tableRows = (invoice.items || []).map((item, idx) => {
    const base = [
      String(idx + 1),
      item.item_name,
      item.hsn_code || '-',
      `${item.quantity} ${item.unit}`,
      Number(item.rate).toFixed(2),
    ];
    if (hasDiscount) {
      base.push(item.discount_pct ? `${item.discount_pct}%` : '0%');
    }
    base.push(Number(item.taxable_amount).toFixed(2));
    if (invoice.is_interstate) {
      base.push(`${item.gst_rate}% (${Number(item.igst_amount).toFixed(2)})`);
    } else {
      base.push(`${item.gst_rate / 2}% (${Number(item.cgst_amount).toFixed(2)})`);
      base.push(`${item.gst_rate / 2}% (${Number(item.sgst_amount).toFixed(2)})`);
    }
    base.push(Number(item.total_amount).toFixed(2));
    return base;
  });

  autoTable(doc, {
    startY: yPos,
    head: [tableColumns],
    body: tableRows,
    theme: 'grid',
    showHead: 'everyPage',
    margin: { left: margin, right: margin, bottom: 20 },
    styles: { fontSize: 7.8, cellPadding: 2.2, textColor: [26, 28, 26], overflow: 'linebreak' },
    headStyles: { fillColor: [26, 28, 26], textColor: [255, 255, 255], fontStyle: 'bold' },
  });

  // @ts-expect-error autoTable attaches lastAutoTable
  let finalY = doc.lastAutoTable.finalY + 8;
  if (finalY > pageHeight - 75) {
    doc.addPage();
    finalY = 20;
  }

  const summaryWidth = 82;
  const summaryX = pageWidth - margin - summaryWidth;
  const leftBoxWidth = summaryX - margin - 8;
  const startLeftY = finalY;

  doc.setFontSize(8.5);
  doc.setTextColor(87, 66, 61);
  doc.setFont('helvetica', 'normal');

  if (hasDiscount) {
    doc.text('Total Discount:', summaryX, finalY);
    doc.text(`- INR ${Number(invoice.discount_total).toFixed(2)}`, pageWidth - margin, finalY, {
      align: 'right',
    });
    finalY += 5;
  }

  doc.text('Taxable Subtotal:', summaryX, finalY);
  doc.text(`INR ${Number(invoice.subtotal).toFixed(2)}`, pageWidth - margin, finalY, {
    align: 'right',
  });
  finalY += 5;

  if (invoice.is_interstate) {
    doc.text('Integrated GST (IGST):', summaryX, finalY);
    doc.text(`INR ${Number(invoice.igst_amount).toFixed(2)}`, pageWidth - margin, finalY, {
      align: 'right',
    });
    finalY += 5;
  } else {
    doc.text('Central GST (CGST):', summaryX, finalY);
    doc.text(`INR ${Number(invoice.cgst_amount).toFixed(2)}`, pageWidth - margin, finalY, {
      align: 'right',
    });
    finalY += 5;
    doc.text('State GST (SGST):', summaryX, finalY);
    doc.text(`INR ${Number(invoice.sgst_amount).toFixed(2)}`, pageWidth - margin, finalY, {
      align: 'right',
    });
    finalY += 5;
  }

  if (invoice.round_off && Math.abs(invoice.round_off) > 0) {
    doc.text('Round Off:', summaryX, finalY);
    doc.text(
      `${invoice.round_off >= 0 ? '+' : ''}INR ${Number(invoice.round_off).toFixed(2)}`,
      pageWidth - margin,
      finalY,
      { align: 'right' }
    );
    finalY += 5;
  }

  doc.setFillColor(244, 243, 240);
  doc.rect(summaryX - 2, finalY - 3.5, summaryWidth + 2, 9, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(108, 22, 5);
  doc.text('Grand Total:', summaryX, finalY + 2.5);
  doc.text(`INR ${Number(invoice.grand_total).toFixed(2)}`, pageWidth - margin, finalY + 2.5, {
    align: 'right',
  });
  finalY += 10;

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(21, 106, 94);
  doc.text('Amount Paid:', summaryX, finalY);
  doc.text(`INR ${Number(invoice.paid_amount).toFixed(2)}`, pageWidth - margin, finalY, {
    align: 'right',
  });
  finalY += 5;

  const balanceDue = Math.max(0, Number(invoice.grand_total) - Number(invoice.paid_amount));
  doc.setTextColor(186, 26, 26);
  doc.setFont('helvetica', 'bold');
  doc.text('Balance Due:', summaryX, finalY);
  doc.text(`INR ${balanceDue.toFixed(2)}`, pageWidth - margin, finalY, { align: 'right' });
  finalY += 6;

  // Left side: Amount in words, Bank Details, Notes & Terms (with dynamic overflow guards)
  let leftY = startLeftY;
  const splitWords = doc.splitTextToSize(
    numberToWordsINR(Number(invoice.grand_total)),
    leftBoxWidth - 6
  );
  const wordsBoxHeight = Math.max(16, 10 + splitWords.length * 4);
  doc.setFillColor(250, 249, 246);
  doc.roundedRect(margin, leftY - 3, leftBoxWidth, wordsBoxHeight, 1.5, 1.5, 'F');
  doc.setTextColor(87, 66, 61);
  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'bold');
  doc.text('AMOUNT IN WORDS:', margin + 3, leftY + 2);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(26, 28, 26);
  doc.text(splitWords, margin + 3, leftY + 7);
  leftY += wordsBoxHeight + 3;

  const ensureSpace = (neededMm: number) => {
    if (leftY + neededMm > pageHeight - 32) {
      doc.addPage();
      leftY = 20;
      finalY = 20;
    }
  };

  if (settings?.bank_name || settings?.bank_account_no || settings?.upi_id) {
    ensureSpace(16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(87, 66, 61);
    doc.text('BANK REMITTANCE DETAILS:', margin, leftY);
    leftY += 4;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(26, 28, 26);
    if (settings.bank_name) {
      const bankLines = doc.splitTextToSize(
        `Bank: ${settings.bank_name}  |  IFSC: ${settings.bank_ifsc || '-'}`,
        leftBoxWidth
      );
      doc.text(bankLines, margin, leftY);
      leftY += bankLines.length * 4;
    }
    if (settings.bank_account_no || settings.upi_id) {
      const acLines = doc.splitTextToSize(
        `A/C: ${settings.bank_account_no || '-'}  |  UPI: ${settings.upi_id || '-'}`,
        leftBoxWidth
      );
      doc.text(acLines, margin, leftY);
      leftY += acLines.length * 4 + 2;
    }
  }

  if (invoice.notes) {
    const noteLines = doc.splitTextToSize(invoice.notes, leftBoxWidth);
    ensureSpace(8 + noteLines.length * 3.8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(87, 66, 61);
    doc.text('NOTES:', margin, leftY);
    leftY += 4;
    doc.setFont('helvetica', 'normal');
    doc.text(noteLines, margin, leftY);
    leftY += noteLines.length * 3.8 + 3;
  }

  if (invoice.terms) {
    const termLines = doc.splitTextToSize(invoice.terms, leftBoxWidth);
    ensureSpace(8 + termLines.length * 3.8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(87, 66, 61);
    doc.text('TERMS & CONDITIONS:', margin, leftY);
    leftY += 4;
    doc.setFont('helvetica', 'normal');
    doc.text(termLines, margin, leftY);
    leftY += termLines.length * 3.8 + 3;
  }

  if (showSignature) {
    if (Math.max(leftY, finalY) > pageHeight - 30) {
      doc.addPage();
    }
    const footerY = pageHeight - 25;
    doc.setDrawColor(199, 198, 196);
    doc.line(pageWidth - margin - 60, footerY, pageWidth - margin, footerY);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(26, 28, 26);
    doc.text(`For ${companyName}`, pageWidth - margin - 30, footerY + 4, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(87, 66, 61);
    doc.text('Authorized Signatory', pageWidth - margin - 30, footerY + 8, { align: 'center' });
  }

  doc.save(`${invoice.invoice_number}.pdf`);
}

export function generatePaymentReceiptPDF(payment: Payment, company: Company) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;

  doc.setFillColor(108, 22, 5);
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(company.name.toUpperCase(), margin, 11);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(
    payment.payment_type === 'received' ? 'PAYMENT RECEIPT VOUCHER' : 'SUPPLIER PAYMENT VOUCHER',
    margin,
    18
  );

  let y = 34;
  doc.setTextColor(26, 28, 26);
  doc.setFontSize(9);

  const rows: Array<[string, string]> = [
    ['Transaction ID', payment.transaction_number],
    ['Payment Date', payment.payment_date],
    ['Payment Type', payment.payment_type === 'received' ? 'Customer Receipt' : 'Supplier Payout'],
    ['Party Name', payment.party?.name || '-'],
    ['Linked Invoice', payment.invoice?.invoice_number || 'On-Account Settlement'],
    ['Payment Mode', payment.payment_mode.replace('_', ' ').toUpperCase()],
    ['Reference / UTR', payment.reference_no || '-'],
    ['Status', payment.status.toUpperCase()],
    ['Amount', formatInrForPdf(payment.amount)],
    ['Amount in Words', numberToWordsINR(payment.amount)],
  ];

  autoTable(doc, {
    startY: y,
    body: rows,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 3, textColor: [26, 28, 26], overflow: 'linebreak' },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 42, fillColor: [244, 243, 240] },
    },
  });

  if (payment.notes) {
    // @ts-expect-error autoTable sets lastAutoTable
    y = doc.lastAutoTable.finalY + 8;
    const noteLines = doc.splitTextToSize(`Notes: ${payment.notes}`, pageWidth - margin * 2);
    if (y + noteLines.length * 4 > pageHeight - 12) {
      doc.addPage();
      y = 18;
    }
    doc.setFontSize(8);
    doc.setTextColor(87, 66, 61);
    doc.text(noteLines, margin, y);
  }

  doc.save(`${payment.transaction_number}.pdf`);
}

export function generatePartyLedgerPDF(
  party: Party,
  entries: LedgerEntry[],
  currentBalance: number,
  company: Company
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;

  doc.setFillColor(108, 22, 5);
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(`${company.name.toUpperCase()} — STATEMENT OF ACCOUNT`, margin, 11);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Party: ${party.name}  |  GSTIN: ${party.gstin || 'URP'}  |  State: ${party.state}`, margin, 18);

  autoTable(doc, {
    startY: 32,
    head: [['Date', 'Voucher Ref', 'Description', 'Debit (INR)', 'Credit (INR)', 'Balance (INR)']],
    body: entries.map((e) => [
      e.date,
      e.reference,
      e.description,
      e.debit > 0 ? e.debit.toFixed(2) : '-',
      e.credit > 0 ? e.credit.toFixed(2) : '-',
      e.balance.toFixed(2),
    ]),
    theme: 'grid',
    showHead: 'everyPage',
    margin: { left: margin, right: margin, bottom: 20 },
    styles: { fontSize: 8, cellPadding: 2.2, overflow: 'linebreak' },
    headStyles: { fillColor: [26, 28, 26], textColor: [255, 255, 255] },
  });

  // @ts-expect-error autoTable sets lastAutoTable
  let finalY = doc.lastAutoTable.finalY + 8;
  if (finalY > pageHeight - 20) {
    doc.addPage();
    finalY = 20;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(26, 28, 26);
  const label =
    currentBalance > 0
      ? 'Closing Receivable Balance'
      : currentBalance < 0
      ? 'Closing Payable Balance'
      : 'Closing Balance (Settled)';
  doc.text(`${label}: ${formatInrForPdf(Math.abs(currentBalance))}`, margin, finalY);

  doc.save(`Ledger-${party.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
}
