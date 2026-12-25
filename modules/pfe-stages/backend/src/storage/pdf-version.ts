import { Header, StreamableFile, applyDecorators } from '@nestjs/common';
import type { DocumentStorage } from './document-storage.js';
import { attachmentDisposition } from './file-name.js';
import type { PdfColumns } from './pdf-upload.js';

/** Version déposée, telle que l'API la rend : la clé de stockage n'est jamais exposée. */
export interface PdfVersionView {
  id: string;
  version: number;
  fileName: string;
  size: number;
  sha256: string;
  uploadedBy: string;
  createdAt: string;
}

export function toPdfVersionView(
  row: PdfColumns & { id: string; version: number; uploadedBy: string; createdAt: Date },
): PdfVersionView {
  const { id, version, fileName, size, sha256, uploadedBy, createdAt } = row;
  return { id, version, fileName, size, sha256, uploadedBy, createdAt: createdAt.toISOString() };
}

/** En-têtes d'un fichier privé : ni deviné par le navigateur, ni gardé en cache. */
export const PrivateDownload = () =>
  applyDecorators(
    Header('X-Content-Type-Options', 'nosniff'),
    Header('Cache-Control', 'private, no-store'),
  );

export async function pdfAttachment(
  storage: DocumentStorage,
  row: PdfColumns,
): Promise<StreamableFile> {
  return new StreamableFile(await storage.open(row.storageKey), {
    type: 'application/pdf',
    disposition: attachmentDisposition(row.fileName),
    length: row.size,
  });
}
