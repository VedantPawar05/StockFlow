import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Invoice, CompanySettings } from '@/types/database';
import { formatCurrency, numberToWordsINR } from './gst';

export function generateInvoicePDF(invoice: Invoice, company: CompanySettings) {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;

  // Header Banner
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 28, 'F');

  // Company Name & Tagline
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(company.company_name.toUpperCase(), margin, 12);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225);
  doc.text(`GSTIN: ${company.gstin || 'UNREGISTERED'}  |  State: ${company.state}`, margin, 18);
  doc.text(`${company.address || ''}, ${company.city || ''} ${company.pincode || ''}  |  Ph: ${company.phone || ''}`, margin, 23);

  // Title: TAX INVOICE
  doc.setFillColor(2, 132, 199); // primary-600
  doc.roundedRect(pageWidth - margin - 45, 8, 45, 12, 2, 2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('TAX INVOICE', pageWidth - margin - 22.5, 15.5, { align: 'center' });

  // Invoice Details Box & Bill To Box
  let yPos = 36;
  doc.setTextColor(15, 23, 42);

  // Left Column: Bill To
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('BILLED TO (BUYER):', margin, yPos);
  
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(invoice.party?.name || 'Customer Name', margin, yPos + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105); // slate-600

  let buyerY = yPos + 11;
  if (invoice.party?.address) {
    doc.text(invoice.party.address, margin, buyerY);
    buyerY += 4.5;
  }
  if (invoice.party?.city || invoice.party?.state) {
    doc.text(`${invoice.party?.city || ''} ${invoice.party?.pincode ? '- ' + invoice.party.pincode : ''}, ${invoice.party?.state || ''}`, margin, buyerY);
    buyerY += 4.5;
  }
  doc.setFont('helvetica', 'bold');
  doc.text(`GSTIN: ${invoice.party?.gstin || 'URP / Not Provided'}`, margin, buyerY);
  buyerY += 4.5;
  doc.setFont('helvetica', 'normal');
  if (invoice.party?.phone) {
    doc.text(`Contact: ${invoice.party.phone}`, margin, buyerY);
  }

  // Right Column: Invoice Meta
  const rightColX = pageWidth - margin - 65;
  doc.setFillColor(248, 250, 252); // slate-50
  doc.setDrawColor(226, 232, 240); // slate-200
  doc.roundedRect(rightColX - 4, yPos - 3, 69, 32, 2, 2, 'FD');

  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  
  doc.setFont('helvetica', 'bold');
  doc.text('Invoice No:', rightColX, yPos + 3);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(2, 132, 199);
  doc.text(invoice.invoice_number, pageWidth - margin, yPos + 3, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'normal');
  doc.text('Invoice Date:', rightColX, yPos + 9);
  doc.text(invoice.invoice_date, pageWidth - margin, yPos + 9, { align: 'right' });

  doc.text('Due Date:', rightColX, yPos + 15);
  doc.text(invoice.due_date || 'On Receipt', pageWidth - margin, yPos + 15, { align: 'right' });

  doc.text('Place of Supply:', rightColX, yPos + 21);
  doc.text(invoice.place_of_supply, pageWidth - margin, yPos + 21, { align: 'right' });

  doc.text('Tax Nature:', rightColX, yPos + 27);
  doc.text(invoice.is_interstate ? 'Inter-state (IGST)' : 'Intra-state (CGST+SGST)', pageWidth - margin, yPos + 27, { align: 'right' });

  yPos = Math.max(buyerY + 8, yPos + 36);

  // Line items table
  const tableColumns = invoice.is_interstate 
    ? ['#', 'Item Description', 'HSN', 'Qty', 'Rate', 'Taxable', 'IGST', 'Total']
    : ['#', 'Item Description', 'HSN', 'Qty', 'Rate', 'Taxable', 'CGST', 'SGST', 'Total'];

  const tableRows = (invoice.items || []).map((item, idx) => {
    if (invoice.is_interstate) {
      return [
        (idx + 1).toString(),
        item.item_name,
        item.hsn_code || '-',
        `${item.quantity} ${item.unit}`,
        item.rate.toFixed(2),
        item.taxable_amount.toFixed(2),
        `${item.gst_rate}% (₹${item.igst_amount.toFixed(2)})`,
        item.total_amount.toFixed(2)
      ];
    } else {
      return [
        (idx + 1).toString(),
        item.item_name,
        item.hsn_code || '-',
        `${item.quantity} ${item.unit}`,
        item.rate.toFixed(2),
        item.taxable_amount.toFixed(2),
        `${(item.gst_rate / 2)}% (₹${item.cgst_amount.toFixed(2)})`,
        `${(item.gst_rate / 2)}% (₹${item.sgst_amount.toFixed(2)})`,
        item.total_amount.toFixed(2)
      ];
    }
  });

  autoTable(doc, {
    startY: yPos,
    head: [tableColumns],
    body: tableRows,
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 2.5,
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [30, 41, 59], // slate-800
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { halign: 'left' },
      2: { halign: 'center', cellWidth: 18 },
      3: { halign: 'right', cellWidth: 18 },
      4: { halign: 'right', cellWidth: 18 },
      5: { halign: 'right', cellWidth: 22 },
      6: { halign: 'right', cellWidth: invoice.is_interstate ? 28 : 22 },
      7: { halign: 'right', cellWidth: 22 },
      8: { halign: 'right', cellWidth: 22 },
    },
  });

  // Position after table
  // @ts-expect-error autoTable adds lastAutoTable to doc
  let finalY = doc.lastAutoTable.finalY + 6;

  // Summary and Totals Box
  const summaryWidth = 85;
  const summaryX = pageWidth - margin - summaryWidth;

  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);

  doc.text('Taxable Subtotal:', summaryX, finalY);
  doc.text(`₹ ${invoice.subtotal.toFixed(2)}`, pageWidth - margin, finalY, { align: 'right' });
  finalY += 5;

  if (invoice.is_interstate) {
    doc.text('Integrated GST (IGST):', summaryX, finalY);
    doc.text(`₹ ${invoice.igst_amount.toFixed(2)}`, pageWidth - margin, finalY, { align: 'right' });
    finalY += 5;
  } else {
    doc.text('Central GST (CGST):', summaryX, finalY);
    doc.text(`₹ ${invoice.cgst_amount.toFixed(2)}`, pageWidth - margin, finalY, { align: 'right' });
    finalY += 5;

    doc.text('State GST (SGST):', summaryX, finalY);
    doc.text(`₹ ${invoice.sgst_amount.toFixed(2)}`, pageWidth - margin, finalY, { align: 'right' });
    finalY += 5;
  }

  doc.text('Total GST Tax:', summaryX, finalY);
  doc.text(`₹ ${invoice.total_tax.toFixed(2)}`, pageWidth - margin, finalY, { align: 'right' });
  finalY += 6;

  // Grand Total Highlight
  doc.setFillColor(241, 245, 249); // slate-100
  doc.rect(summaryX - 2, finalY - 4, summaryWidth + 2, 9, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Grand Total:', summaryX, finalY + 2);
  doc.text(`₹ ${invoice.grand_total.toFixed(2)}`, pageWidth - margin, finalY + 2, { align: 'right' });
  finalY += 10;

  // Paid & Balance Due
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(22, 101, 52); // green-700
  doc.text('Amount Received / Paid:', summaryX, finalY);
  doc.text(`₹ ${invoice.paid_amount.toFixed(2)}`, pageWidth - margin, finalY, { align: 'right' });
  finalY += 5;

  const balanceDue = Math.max(0, invoice.grand_total - invoice.paid_amount);
  doc.setTextColor(185, 28, 28); // red-700
  doc.setFont('helvetica', 'bold');
  doc.text('Balance Due:', summaryX, finalY);
  doc.text(`₹ ${balanceDue.toFixed(2)}`, pageWidth - margin, finalY, { align: 'right' });
  finalY += 10;

  // Amount in words (on the left)
  const leftBoxWidth = summaryX - margin - 8;
  const leftBoxY = finalY - 26;

  doc.setFillColor(250, 250, 250);
  doc.roundedRect(margin, leftBoxY, leftBoxWidth, 26, 2, 2, 'F');
  doc.setTextColor(71, 85, 105);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text('AMOUNT IN WORDS:', margin + 4, leftBoxY + 5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  const wordsText = numberToWordsINR(invoice.grand_total);
  const splitWords = doc.splitTextToSize(wordsText, leftBoxWidth - 8);
  doc.text(splitWords, margin + 4, leftBoxY + 11);

  if (invoice.notes) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text('Terms / Notes:', margin + 4, leftBoxY + 19);
    doc.setFont('helvetica', 'normal');
    doc.text(invoice.notes, margin + 4, leftBoxY + 23);
  }

  // Signatory & Footer
  const footerY = 270;
  doc.setDrawColor(203, 213, 225);
  doc.line(pageWidth - margin - 60, footerY, pageWidth - margin, footerY);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`For ${company.company_name}`, pageWidth - margin - 30, footerY + 4, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text('Authorized Signatory', pageWidth - margin - 30, footerY + 8, { align: 'center' });

  // Save/Download
  doc.save(`${invoice.invoice_number}.pdf`);
}
