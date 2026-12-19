import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface ExcelSheetData {
  name: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}

function escapeXml(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeSheetName(name: string): string {
  return name.replace(/[\\/?*\[\]:]/g, '').slice(0, 31) || 'Sheet';
}

export function exportToExcelWorkbook(filename: string, sheets: ExcelSheetData[]) {
  const worksheetsXml = sheets
    .map((sheet) => {
      const headerRow = `<Row>${sheet.headers
        .map(
          (h) =>
            `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(String(h))}</Data></Cell>`
        )
        .join('')}</Row>`;

      const dataRows = sheet.rows
        .map(
          (row) =>
            `<Row>${row
              .map((cell) => {
                if (typeof cell === 'number' && Number.isFinite(cell)) {
                  return `<Cell><Data ss:Type="Number">${cell}</Data></Cell>`;
                }
                return `<Cell><Data ss:Type="String">${escapeXml(String(cell ?? ''))}</Data></Cell>`;
              })
              .join('')}</Row>`
        )
        .join('');

      return `<Worksheet ss:Name="${escapeXml(sanitizeSheetName(sheet.name))}"><Table>${headerRow}${dataRows}</Table></Worksheet>`;
    })
    .join('');

  const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Header">
   <Font ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#6C1605" ss:Pattern="Solid"/>
  </Style>
 </Styles>
 ${worksheetsXml}
</Workbook>`;

  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.xls') ? filename : `${filename}.xls`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface PdfReportSection {
  title: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}

export function exportReportPDF(
  title: string,
  subtitle: string,
  companyName: string,
  sections: PdfReportSection[],
  filename: string
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;

  doc.setFillColor(108, 22, 5); // #6C1605 StockFlow primary
  doc.rect(0, 0, pageWidth, 24, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(companyName.toUpperCase(), margin, 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`${title}  |  ${subtitle}`, margin, 18);

  let yPos = 32;

  sections.forEach((sec, index) => {
    if (index > 0 && yPos > 240) {
      doc.addPage();
      yPos = 20;
    }

    doc.setTextColor(26, 28, 26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(sec.title, margin, yPos);
    yPos += 4;

    autoTable(doc, {
      startY: yPos,
      head: [sec.headers],
      body: sec.rows.map((r) => r.map((c) => String(c ?? ''))),
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 2.2, textColor: [26, 28, 26] },
      headStyles: { fillColor: [108, 22, 5], textColor: [255, 255, 255], fontStyle: 'bold' },
    });

    // @ts-expect-error autoTable sets lastAutoTable
    yPos = doc.lastAutoTable.finalY + 10;
  });

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export function exportJsonFile(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.json') ? filename : `${filename}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
