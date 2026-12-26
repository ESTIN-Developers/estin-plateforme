import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Module,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import {
  CORE_DATA_API_PREFIX,
  type FileCreate,
  type FileObject as ContractFileObject,
} from '@estin/core-data-contracts';
import { ALL_ROLES, hasAnyRole } from '../common/auth.js';
import { assertPattern, forbidden, invalidFields, notFound } from '../common/errors.js';
import type { HeaderWriter } from '../common/http.js';
import { nextFileId } from '../common/ids.js';
import { PayloadReader } from '../common/validation.js';
import type { FileObject as FileObjectRow } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const FILE_ID_PATTERN = /^fil-[0-9]{4}$/;
const FILE_FIELDS = ['fileName', 'mimeType', 'contentBase64'] as const;

/** Types MIME autorisés par le contrat (`FileMimeType`). */
const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
] as const;

/** Taille maximale d'un fichier une fois décodé (5 Mo). */
const MAX_FILE_BYTES = 5 * 1024 * 1024;

/**
 * Racine du stockage local des fichiers : `platform/core-data/storage/`.
 * Résolu depuis l'emplacement du module (`api/src/files/` ou `api/dist/files/`), jamais depuis le
 * répertoire courant, pour rester stable quel que soit l'appelant.
 */
const STORAGE_ROOT = fileURLToPath(new URL('../../../storage/', import.meta.url));

/** Réponse binaire minimale (évite d'importer les types Express). */
interface ContentResponse {
  setHeader(name: string, value: string): void;
  send(body: Buffer): void;
}

/**
 * Nettoie un nom de fichier : ne garde que le dernier segment du chemin, retire les segments
 * vides, `.` et `..`, et supprime les caractères de contrôle. Empêche toute traversée de chemin ;
 * en dernier recours, `fichier`.
 */
function sanitizeFileName(fileName: string): string {
  const segments = fileName
    .replace(/\\/g, '/')
    .split('/')
    .filter((segment) => segment !== '' && segment !== '.' && segment !== '..');
  let base = (segments[segments.length - 1] ?? '').trim();
  if (base.length === 0) {
    base = 'fichier';
  }
  return base.slice(0, 255);
}

/** Ligne Prisma → fichier du contrat (`storageKey` et `deletedAt` restent internes). */
function mapFileObject(row: FileObjectRow): ContractFileObject {
  return {
    id: row.id,
    ownerId: row.ownerId,
    fileName: row.fileName,
    mimeType: row.mimeType,
    size: row.size,
    sha256: row.sha256,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class FilesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(body: unknown, user: AuthenticatedUser): Promise<ContractFileObject> {
    const input = this.parseBody(body);

    const content = Buffer.from(input.contentBase64, 'base64');
    if (content.length === 0) {
      invalidFields([
        { path: 'contentBase64', rule: 'MIN_LENGTH', message: 'Le contenu ne peut pas être vide.' },
      ]);
    }
    if (content.length > MAX_FILE_BYTES) {
      invalidFields([
        {
          path: 'contentBase64',
          rule: 'MAX_LENGTH',
          message: 'Le fichier ne peut pas dépasser 5 Mo.',
        },
      ]);
    }

    const fileName = sanitizeFileName(input.fileName);
    const sha256 = createHash('sha256').update(content).digest('hex');

    const fileId = await this.prisma.$transaction(async (tx) => {
      const id = await nextFileId(tx);
      await tx.fileObject.create({
        data: {
          id,
          ownerId: user.personId,
          fileName,
          mimeType: input.mimeType,
          size: content.length,
          sha256,
          storageKey: id,
        },
      });
      return id;
    });

    await mkdir(STORAGE_ROOT, { recursive: true });
    await writeFile(join(STORAGE_ROOT, fileId), content);

    return this.get(fileId, user);
  }

  async get(fileId: string, user: AuthenticatedUser): Promise<ContractFileObject> {
    assertPattern(fileId, FILE_ID_PATTERN, 'path.fileId');
    const row = await this.prisma.fileObject.findUnique({ where: { id: fileId } });
    if (row === null || row.deletedAt !== null) {
      notFound(fileId);
    }
    this.assertAccess(row.ownerId, user);
    return mapFileObject(row);
  }

  async readContent(
    fileId: string,
    user: AuthenticatedUser,
  ): Promise<{ content: Buffer; mimeType: string; fileName: string }> {
    assertPattern(fileId, FILE_ID_PATTERN, 'path.fileId');
    const row = await this.prisma.fileObject.findUnique({ where: { id: fileId } });
    if (row === null || row.deletedAt !== null) {
      notFound(fileId);
    }
    this.assertAccess(row.ownerId, user);
    const content = await readFile(join(STORAGE_ROOT, row.storageKey));
    return { content, mimeType: row.mimeType, fileName: row.fileName };
  }

  /** Suppression logique : `deletedAt` est renseigné, le contenu n'est plus servi. */
  async remove(fileId: string, user: AuthenticatedUser): Promise<void> {
    assertPattern(fileId, FILE_ID_PATTERN, 'path.fileId');
    const row = await this.prisma.fileObject.findUnique({ where: { id: fileId } });
    if (row === null || row.deletedAt !== null) {
      notFound(fileId);
    }
    this.assertAccess(row.ownerId, user);
    await this.prisma.fileObject.update({
      where: { id: fileId },
      data: { deletedAt: new Date() },
    });
  }

  private parseBody(body: unknown): FileCreate {
    const reader = new PayloadReader(body, FILE_FIELDS);
    const fileName = reader.requiredString('fileName', { maxLength: 255 });
    const mimeType = reader.requiredEnum('mimeType', ALLOWED_MIME_TYPES);
    const contentBase64 = reader.requiredString('contentBase64');
    reader.finish();
    return { fileName, mimeType, contentBase64 };
  }

  /** Accès : propriétaire ou `administration` ; sinon `403`. */
  private assertAccess(ownerId: string, user: AuthenticatedUser): void {
    if (!hasAnyRole(user, ['administration']) && user.personId !== ownerId) {
      forbidden(['administration']);
    }
  }
}

@Controller('files')
export class FilesController {
  constructor(private readonly service: FilesService) {}

  @Roles(...ALL_ROLES)
  @Post()
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) response: HeaderWriter,
  ): Promise<ContractFileObject> {
    const created = await this.service.create(body, user);
    response.header('Location', `${CORE_DATA_API_PREFIX}/files/${created.id}`);
    return created;
  }

  @Roles(...ALL_ROLES)
  @Get(':fileId')
  get(
    @Param('fileId') fileId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ContractFileObject> {
    return this.service.get(fileId, user);
  }

  @Roles(...ALL_ROLES)
  @Get(':fileId/content')
  async content(
    @Param('fileId') fileId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() response: ContentResponse,
  ): Promise<void> {
    const file = await this.service.readContent(fileId, user);
    response.setHeader('Content-Type', file.mimeType);
    response.setHeader('Content-Length', String(file.content.length));
    response.send(file.content);
  }

  @Roles(...ALL_ROLES)
  @Delete(':fileId')
  @HttpCode(204)
  remove(@Param('fileId') fileId: string, @CurrentUser() user: AuthenticatedUser): Promise<void> {
    return this.service.remove(fileId, user);
  }
}

@Module({
  controllers: [FilesController],
  providers: [FilesService],
})
export class FilesModule {}
