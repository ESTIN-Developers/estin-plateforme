import { Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { LitanPrismaService } from '../database/litan-prisma.service.js';
import { EquipmentService, type EquipmentListQuery } from '../equipment/equipment.service.js';

export type ExportFormat = 'xlsx' | 'pdf';

export interface ExportFile {
  buffer: Buffer;
  contentType: string;
  filename: string;
}

function sanitizePdfText(value: string): string {
  // StandardFonts Helvetica supporte WinAnsi (Latin-1) : remplace les caractères hors plage.
  return value.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
}

@Injectable()
export class ExportsService {
  constructor(
    private readonly prisma: LitanPrismaService,
    private readonly equipmentService: EquipmentService,
  ) {}

  private async toXlsx(
    sheetName: string,
    columns: Array<{ header: string; key: string; width: number }>,
    rows: Array<Record<string, string | number>>,
  ): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'ESTIN — Module LITAN';
    wb.created = new Date();
    const ws = wb.addWorksheet(sheetName);
    ws.columns = columns;
    ws.getRow(1).font = { bold: true };
    for (const row of rows) ws.addRow(row);
    const arrayBuffer = await wb.xlsx.writeBuffer();
    return Buffer.from(arrayBuffer);
  }

  private async toPdf(title: string, headers: string[], rows: string[][]): Promise<Buffer> {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

    let page = doc.addPage([842, 595]); // A4 paysage
    let y = 550;
    const margin = 40;

    page.drawText(sanitizePdfText(title), {
      x: margin,
      y,
      size: 15,
      font: fontBold,
      color: rgb(0.14, 0.19, 0.26),
    });
    y -= 24;

    const colWidth = Math.floor((842 - margin * 2) / Math.max(1, headers.length));

    const drawHeader = () => {
      headers.forEach((h, i) => {
        page.drawText(sanitizePdfText(h).slice(0, 24), {
          x: margin + i * colWidth,
          y,
          size: 9,
          font: fontBold,
          color: rgb(0.2, 0.2, 0.2),
        });
      });
      y -= 16;
    };

    drawHeader();

    for (const row of rows) {
      if (y < 50) {
        page = doc.addPage([842, 595]);
        y = 550;
        drawHeader();
      }
      row.forEach((cell, i) => {
        page.drawText(sanitizePdfText(cell ?? '').slice(0, 28), {
          x: margin + i * colWidth,
          y,
          size: 8.5,
          font,
          color: rgb(0.1, 0.1, 0.1),
        });
      });
      y -= 14;
    }

    return Buffer.from(await doc.save());
  }

  async exportEquipment(query: EquipmentListQuery, format: ExportFormat): Promise<ExportFile> {
    const where = this.equipmentService.buildWhere(query);
    const items = await this.prisma.equipment.findMany({
      where,
      include: { category: true, location: true, supplier: true, assignedTeam: true },
      orderBy: { reference: 'asc' },
    });

    if (format === 'pdf') {
      const buffer = await this.toPdf(
        'Inventaire matériel LITAN',
        ['Référence', 'Désignation', 'Catégorie', 'Emplacement', 'État', 'Détenteur'],
        items.map((e) => [
          e.reference,
          e.designation,
          e.category.name,
          e.location?.name ?? '—',
          e.status,
          e.currentPersonId ?? e.assignedTeam?.name ?? '—',
        ]),
      );
      return {
        buffer,
        contentType: 'application/pdf',
        filename: 'litan-inventaire.pdf',
      };
    }

    const buffer = await this.toXlsx(
      'Inventaire',
      [
        { header: 'Référence', key: 'reference', width: 18 },
        { header: 'Désignation', key: 'designation', width: 34 },
        { header: 'Catégorie', key: 'category', width: 22 },
        { header: 'Emplacement', key: 'location', width: 24 },
        { header: 'Fournisseur', key: 'supplier', width: 22 },
        { header: 'État', key: 'status', width: 16 },
        { header: 'Détenteur / Équipe', key: 'holder', width: 22 },
      ],
      items.map((e) => ({
        reference: e.reference,
        designation: e.designation,
        category: e.category.name,
        location: e.location?.name ?? '',
        supplier: e.supplier?.name ?? '',
        status: e.status,
        holder: e.currentPersonId ?? e.assignedTeam?.name ?? '',
      })),
    );
    return {
      buffer,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: 'litan-inventaire.xlsx',
    };
  }

  async exportEquipmentHistory(id: string, format: ExportFormat): Promise<ExportFile> {
    const history = await this.equipmentService.history(id);
    if (format === 'pdf') {
      const buffer = await this.toPdf(
        `Historique — ${history.equipment.reference} (${history.equipment.designation})`,
        ['Date', 'Type', 'Action', 'Acteur'],
        history.entries.map((e) => [
          e.date.slice(0, 16).replace('T', ' '),
          e.kind,
          e.action,
          e.actor?.fullName ?? e.actor?.id ?? '—',
        ]),
      );
      return {
        buffer,
        contentType: 'application/pdf',
        filename: `litan-historique-${history.equipment.reference}.pdf`,
      };
    }

    const buffer = await this.toXlsx(
      'Historique',
      [
        { header: 'Date', key: 'date', width: 22 },
        { header: 'Type', key: 'kind', width: 16 },
        { header: 'Action', key: 'action', width: 28 },
        { header: 'Acteur', key: 'actor', width: 24 },
      ],
      history.entries.map((e) => ({
        date: e.date,
        kind: e.kind,
        action: e.action,
        actor: e.actor?.fullName ?? e.actor?.id ?? '',
      })),
    );
    return {
      buffer,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: `litan-historique-${history.equipment.reference}.xlsx`,
    };
  }

  async exportComponents(format: ExportFormat): Promise<ExportFile> {
    const items = await this.prisma.component.findMany({
      include: { location: true },
      orderBy: { name: 'asc' },
    });

    if (format === 'pdf') {
      const buffer = await this.toPdf(
        'Stock des composants LITAN',
        ['Nom', 'Type', 'Quantité', 'Seuil', 'Emplacement', 'Alerte'],
        items.map((c) => [
          c.name,
          c.type,
          String(c.quantity),
          String(c.minThreshold),
          c.location?.name ?? '—',
          c.quantity <= c.minThreshold ? 'STOCK FAIBLE' : 'OK',
        ]),
      );
      return {
        buffer,
        contentType: 'application/pdf',
        filename: 'litan-composants.pdf',
      };
    }

    const buffer = await this.toXlsx(
      'Composants',
      [
        { header: 'Nom', key: 'name', width: 28 },
        { header: 'Type', key: 'type', width: 20 },
        { header: 'Quantité', key: 'quantity', width: 12 },
        { header: 'Seuil minimal', key: 'minThreshold', width: 14 },
        { header: 'Emplacement', key: 'location', width: 24 },
        { header: 'Alerte', key: 'alert', width: 14 },
      ],
      items.map((c) => ({
        name: c.name,
        type: c.type,
        quantity: c.quantity,
        minThreshold: c.minThreshold,
        location: c.location?.name ?? '',
        alert: c.quantity <= c.minThreshold ? 'STOCK FAIBLE' : 'OK',
      })),
    );
    return {
      buffer,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: 'litan-composants.xlsx',
    };
  }

  async exportInterventions(format: ExportFormat): Promise<ExportFile> {
    const items = await this.prisma.intervention.findMany({
      include: { equipment: true },
      orderBy: { date: 'desc' },
    });

    if (format === 'pdf') {
      const buffer = await this.toPdf(
        'Interventions de maintenance LITAN',
        ['Date', 'Matériel', 'Type', 'Statut', 'Intervenant', 'Résultat'],
        items.map((i) => [
          i.date.toISOString().slice(0, 10),
          i.equipment.reference,
          i.type,
          i.status,
          i.technician ?? '—',
          i.result ?? i.description ?? '—',
        ]),
      );
      return {
        buffer,
        contentType: 'application/pdf',
        filename: 'litan-interventions.pdf',
      };
    }

    const buffer = await this.toXlsx(
      'Interventions',
      [
        { header: 'Date', key: 'date', width: 16 },
        { header: 'Référence matériel', key: 'reference', width: 18 },
        { header: 'Désignation', key: 'designation', width: 28 },
        { header: 'Type', key: 'type', width: 14 },
        { header: 'Statut', key: 'status', width: 12 },
        { header: 'Intervenant', key: 'technician', width: 20 },
        { header: 'Coût', key: 'cost', width: 12 },
        { header: 'Résultat', key: 'result', width: 32 },
      ],
      items.map((i) => ({
        date: i.date.toISOString().slice(0, 10),
        reference: i.equipment.reference,
        designation: i.equipment.designation,
        type: i.type,
        status: i.status,
        technician: i.technician ?? '',
        cost: i.cost ? Number(i.cost) : 0,
        result: i.result ?? i.description ?? '',
      })),
    );
    return {
      buffer,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: 'litan-interventions.xlsx',
    };
  }
}
