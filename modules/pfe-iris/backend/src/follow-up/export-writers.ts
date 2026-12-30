import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

export interface ExportColumn {
  header: string;
  width: number;
}

export interface ExportDataset {
  title: string;
  subtitle: string;
  sheetName: string;
  columns: ExportColumn[];
  rows: string[][];
}

export async function writeXlsx(dataset: ExportDataset): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'PFE IRIS';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(dataset.sheetName.slice(0, 31));
  const lastCol = Math.max(1, dataset.columns.length);

  sheet.addRow([dataset.title]);
  sheet.mergeCells(1, 1, 1, lastCol);
  const titleCell = sheet.getCell(1, 1);
  titleCell.font = { bold: true, size: 14, color: { argb: 'FF192F59' } };
  titleCell.alignment = { vertical: 'middle' };
  sheet.getRow(1).height = 24;

  sheet.addRow([dataset.subtitle]);
  sheet.mergeCells(2, 1, 2, lastCol);
  const subtitleCell = sheet.getCell(2, 1);
  subtitleCell.font = { italic: true, size: 10, color: { argb: 'FF475467' } };

  sheet.addRow([]);

  const headerRow = sheet.addRow(dataset.columns.map((c) => c.header));
  headerRow.height = 20;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF192F59' },
    };
    cell.alignment = { vertical: 'middle', wrapText: true };
  });

  for (const row of dataset.rows) {
    const added = sheet.addRow(row);
    added.alignment = { vertical: 'top', wrapText: true };
  }

  dataset.columns.forEach((col, index) => {
    sheet.getColumn(index + 1).width = col.width;
  });

  sheet.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: 4, column: lastCol },
  };
  sheet.views = [{ state: 'frozen', ySplit: 4 }];

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function writePdf(dataset: ExportDataset): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 36,
      bufferPages: true,
      info: {
        Title: dataset.title,
        Author: 'PFE IRIS — ESTIN',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const totalWeight = dataset.columns.reduce((sum, col) => sum + col.width, 0) || 1;
    const colWidths = dataset.columns.map((col) => (col.width / totalWeight) * pageWidth);
    const startX = doc.page.margins.left;
    const bottomLimit = doc.page.height - doc.page.margins.bottom - 24;

    const drawHeader = (y: number): number => {
      doc.save();
      doc.rect(startX, y, pageWidth, 22).fill('#192F59');
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.5);
      let x = startX;
      dataset.columns.forEach((col, i) => {
        const w = colWidths[i] ?? 60;
        doc.text(col.header, x + 4, y + 6, { width: w - 8, lineBreak: false, ellipsis: true });
        x += w;
      });
      doc.restore();
      return y + 22;
    };

    doc.fillColor('#192F59').font('Helvetica-Bold').fontSize(14);
    doc.text(dataset.title, startX, doc.page.margins.top, { width: pageWidth });
    doc.fillColor('#475467').font('Helvetica-Oblique').fontSize(9);
    doc.text(dataset.subtitle, startX, doc.y + 2, { width: pageWidth });

    let y = drawHeader(doc.y + 12);

    doc.font('Helvetica').fontSize(8);
    dataset.rows.forEach((row, rowIndex) => {
      const rowHeight = Math.max(
        18,
        ...row.map((cell, colIndex) => {
          const w = (colWidths[colIndex] ?? 60) - 8;
          return doc.heightOfString(cell, { width: w }) + 8;
        }),
      );

      if (y + rowHeight > bottomLimit) {
        doc.addPage();
        y = drawHeader(doc.page.margins.top);
      }

      if (rowIndex % 2 === 1) {
        doc.save();
        doc.rect(startX, y, pageWidth, rowHeight).fill('#F5F7FA');
        doc.restore();
      }

      doc.fillColor('#1D2939').font('Helvetica').fontSize(8);
      let x = startX;
      row.forEach((cell, colIndex) => {
        const w = colWidths[colIndex] ?? 60;
        doc.text(cell, x + 4, y + 4, { width: w - 8 });
        x += w;
      });

      doc
        .moveTo(startX, y + rowHeight)
        .lineTo(startX + pageWidth, y + rowHeight)
        .strokeColor('#D0D5DD')
        .lineWidth(0.5)
        .stroke();

      y += rowHeight;
    });

    const pages = doc.bufferedPageRange();
    for (let i = 0; i < pages.count; i += 1) {
      doc.switchToPage(pages.start + i);
      doc.fillColor('#475467').font('Helvetica').fontSize(8);
      doc.text(
        `Page ${i + 1} / ${pages.count} — ${dataset.rows.length} ligne(s)`,
        startX,
        doc.page.height - doc.page.margins.bottom - 12,
        { width: pageWidth, align: 'right', lineBreak: false },
      );
    }

    doc.end();
  });
}
