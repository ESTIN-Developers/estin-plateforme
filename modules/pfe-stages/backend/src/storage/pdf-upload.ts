import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import {
  UseGuards,
  UseInterceptors,
  applyDecorators,
  type CanActivate,
  type ExecutionContext,
  type Type,
} from '@nestjs/common';
import { FileInterceptor, type MulterModuleOptions } from '@nestjs/platform-express';
import type { AuthenticatedUser } from '@estin/identity-auth';
import type { Caller } from '../common/caller.js';
import { validationFailed } from '../common/errors.js';
import type { DocumentStorage } from './document-storage.js';
import { cleanFileName } from './file-name.js';

export const MAX_PDF_BYTES = 20 * 1024 * 1024;
const PDF_SIGNATURE = Buffer.from('%PDF-');

/** Champ `file` reçu, déjà écrit dans le stockage. */
export interface UploadedPdf {
  originalname: string;
  key: string;
  size: number;
  sha256: string;
}

/** Colonnes communes aux versions de pièces et de rapports. */
export interface PdfColumns {
  storageKey: string;
  fileName: string;
  size: number;
  sha256: string;
}

const badFile = (rule: string, message: string) =>
  validationFailed([{ path: 'file', rule, message }]);

/** Écrit le flux dans le stockage s'il commence par la signature d'un PDF, quel que soit son type déclaré. */
async function storePdf(storage: DocumentStorage, source: Readable) {
  const hash = createHash('sha256');
  let size = 0;
  async function* checked() {
    let head = Buffer.alloc(0);
    const chunks: AsyncIterable<Buffer> = source;
    for await (const chunk of chunks) {
      if (head.length < PDF_SIGNATURE.length) {
        head = Buffer.concat([head, chunk]).subarray(0, PDF_SIGNATURE.length);
      }
      hash.update(chunk);
      size += chunk.length;
      yield chunk;
    }
    // Levée avant la fin du flux : le stockage retire alors ce qu'il a écrit.
    if (!head.equals(PDF_SIGNATURE)) {
      throw badFile('FORMAT', "Ce fichier n'est pas un PDF. Choisissez un fichier PDF.");
    }
  }
  const key = await storage.save(Readable.from(checked()));
  return { key, size, sha256: hash.digest('hex') };
}

/**
 * Réception par Multer, fourni par @nestjs/platform-express : son moteur de stockage transmet le
 * flux au fil de l'eau, sans tenir 20 Mio en mémoire par dépôt. Multer retire les fichiers déjà
 * écrits quand la requête échoue (taille dépassée, envoi interrompu).
 */
export function pdfUploadOptions(storage: DocumentStorage): MulterModuleOptions {
  return {
    storage: {
      _handleFile(
        _request: unknown,
        file: { stream: Readable },
        done: (error: unknown, info?: Omit<UploadedPdf, 'originalname'>) => void,
      ) {
        storePdf(storage, file.stream).then((info) => done(null, info), done);
      },
      _removeFile(_request: unknown, file: UploadedPdf, done: (error: unknown) => void) {
        storage.remove(file.key).then(() => done(null), done);
      },
    },
    // Multer lit les noms de fichiers en latin1 par défaut : les accents seraient abîmés.
    defParamCharset: 'utf8',
    limits: { fileSize: MAX_PDF_BYTES, files: 1, fields: 0 },
  };
}

/**
 * Reçoit le champ multipart `file`. `guard` s'exécute avant que le corps soit lu : un appelant sans
 * droit n'envoie rien dans le stockage.
 */
export const ReceivesPdf = (guard: Type<CanActivate>) =>
  applyDecorators(UseGuards(guard), UseInterceptors(FileInterceptor('file')));

/** Appelant et paramètres de route, pour les gardes de dépôt. */
export function uploadRequest<Params>(context: ExecutionContext) {
  const { user, params } = context
    .switchToHttp()
    .getRequest<{ user: AuthenticatedUser; params: Params }>();
  const caller: Caller = { personId: user.personId, roles: user.roles, token: undefined };
  return { caller, params };
}

/** Enregistre en base le fichier reçu ; si l'enregistrement échoue, le fichier est retiré. */
export async function recordPdf<T>(
  storage: DocumentStorage,
  file: UploadedPdf | undefined,
  record: (pdf: PdfColumns) => Promise<T>,
): Promise<T> {
  if (!file) throw badFile('REQUIRED', 'Choisissez un fichier PDF.');
  const { key, originalname, size, sha256 } = file;
  try {
    return await record({
      storageKey: key,
      fileName: cleanFileName(originalname),
      size,
      sha256,
    });
  } catch (error) {
    await storage.remove(key);
    throw error;
  }
}
