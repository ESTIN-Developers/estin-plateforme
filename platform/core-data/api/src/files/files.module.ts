import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Injectable,
  Module,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  CORE_DATA_API_PREFIX,
  CORE_DATA_ID_PATTERNS,
  type FileMimeType,
  type FileObject,
} from '@estin/core-data-contracts';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import { ALL_ROLES } from '../common/auth.js';
import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig } from '../config/env.js';
import { assertPattern, forbidden, notFound } from '../common/errors.js';
import type { HeaderWriter } from '../common/http.js';
import { nextFileId } from '../common/ids.js';
import { PayloadReader } from '../common/validation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { FILE_STORAGE, LocalFileStorage, type FileStorage } from './file-storage.js';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const FILE_FIELDS = ['fileName', 'mimeType', 'contentBase64'] as const;
const FILE_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
] as const satisfies readonly FileMimeType[];

interface FileInput {
  readonly fileName: string;
  readonly mimeType: FileMimeType;
  readonly content: Buffer;
}

function isValidBase64(value: string): boolean {
  if (value.length === 0 || value.length % 4 !== 0) {
    return false;
  }
  let padding = 0;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code === 61) {
      padding += 1;
      if (padding > 2 || index < value.length - 2) {
        return false;
      }
      continue;
    }
    if (padding > 0) {
      return false;
    }
    const isAlpha = (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
    const isDigit = code >= 48 && code <= 57;
    if (!isAlpha && !isDigit && code !== 43 && code !== 47) {
      return false;
    }
  }
  return true;
}

interface StoredFileRecord {
  readonly id: string;
  readonly ownerId: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly size: number;
  readonly sha256: string;
  readonly createdAt: Date;
  readonly deletedAt: Date | null;
}

interface FileResponse {
  setHeader(name: string, value: string): void;
  send(body: Buffer): void;
}

/** Nettoie un nom de fichier sans jamais conserver de chemin. */
function sanitizeFileName(value: string): string {
  const base = value.replace(/\\/g, '/').split('/').pop() ?? '';
  const cleaned = [...base]
    .filter((char) => {
      const code = char.charCodeAt(0);
      return code >= 0x20 && code !== 0x7f;
    })
    .join('')
    .trim();
  if (cleaned === '' || cleaned === '.' || cleaned === '..') {
    return '';
  }
  return cleaned;
}

function parseFileBody(body: unknown): FileInput {
  const reader = new PayloadReader(body, FILE_FIELDS);
  const fileName = reader.requiredString('fileName', { maxLength: 255 });
  const mimeType = reader.requiredEnum('mimeType', FILE_MIME_TYPES);
  const contentBase64 = reader.requiredString('contentBase64');

  const sanitized = fileName === '' ? '' : sanitizeFileName(fileName);
  if (fileName !== '' && sanitized === '') {
    reader.fail('fileName', 'FORMAT', "Le nom de fichier n'est pas exploitable.");
  }

  let content: Buffer | undefined;
  if (contentBase64 !== '') {
    if (!isValidBase64(contentBase64)) {
      reader.fail('contentBase64', 'FORMAT', 'Le contenu doit être encodé en base64 valide.');
    } else {
      content = Buffer.from(contentBase64, 'base64');
      if (content.length > MAX_FILE_BYTES) {
        reader.fail('contentBase64', 'MAX_LENGTH', 'Le fichier ne peut pas dépasser 5 Mo.');
      }
    }
  }

  reader.finish();
  if (content === undefined) {
    throw new Error('Contenu de fichier absent après validation.');
  }
  return { fileName: sanitized, mimeType, content };
}

function mapStoredFile(row: StoredFileRecord): FileObject {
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
  constructor(
    private readonly prisma: PrismaService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  async upload(body: unknown, user: AuthenticatedUser): Promise<FileObject> {
    const input = parseFileBody(body);
    const id = await this.prisma.$transaction((tx) => nextFileId(tx));
    const sha256 = createHash('sha256').update(input.content).digest('hex');

    await this.storage.write(id, input.content);
    try {
      const row = await this.prisma.fileObject.create({
        data: {
          id,
          ownerId: user.personId,
          fileName: input.fileName,
          mimeType: input.mimeType,
          size: input.content.length,
          sha256,
          storageKey: id,
        },
      });
      return mapStoredFile(row);
    } catch (error) {
      await this.storage.remove(id).catch(() => undefined);
      throw error;
    }
  }

  async getMetadata(fileId: string, user: AuthenticatedUser): Promise<FileObject> {
    const row = await this.findReadable(fileId, user);
    return mapStoredFile(row);
  }

  async getContent(
    fileId: string,
    user: AuthenticatedUser,
  ): Promise<{ readonly file: FileObject; readonly content: Buffer }> {
    const row = await this.findReadable(fileId, user);
    const content = await this.storage.read(row.id);
    return { file: mapStoredFile(row), content };
  }

  async remove(fileId: string, user: AuthenticatedUser): Promise<void> {
    const row = await this.findReadable(fileId, user);
    await this.prisma.fileObject.update({
      where: { id: row.id },
      data: { deletedAt: new Date() },
    });
  }

  private async findReadable(fileId: string, user: AuthenticatedUser): Promise<StoredFileRecord> {
    assertPattern(fileId, CORE_DATA_ID_PATTERNS.file, 'path.fileId');
    const row = await this.prisma.fileObject.findFirst({
      where: { id: fileId, deletedAt: null },
    });
    if (row === null) {
      notFound(fileId);
    }
    if (row.ownerId !== user.personId && !user.roles.includes('administration')) {
      forbidden(['administration']);
    }
    return row;
  }
}

@Controller('files')
export class FilesController {
  constructor(private readonly service: FilesService) {}

  @Roles(...ALL_ROLES)
  @Post()
  async upload(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) response: HeaderWriter,
  ): Promise<FileObject> {
    const created = await this.service.upload(body, user);
    response.header('Location', `${CORE_DATA_API_PREFIX}/files/${created.id}`);
    return created;
  }

  @Roles(...ALL_ROLES)
  @Get(':fileId')
  async metadata(
    @Param('fileId') fileId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<FileObject> {
    return this.service.getMetadata(fileId, user);
  }

  @Roles(...ALL_ROLES)
  @Get(':fileId/content')
  async content(
    @Param('fileId') fileId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() response: FileResponse,
  ): Promise<void> {
    const { content } = await this.service.getContent(fileId, user);
    response.setHeader('Content-Type', 'application/octet-stream');
    response.setHeader('Content-Length', String(content.length));
    response.send(content);
  }

  @Roles(...ALL_ROLES)
  @Delete(':fileId')
  @HttpCode(204)
  async remove(
    @Param('fileId') fileId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    await this.service.remove(fileId, user);
  }
}

@Module({
  controllers: [FilesController],
  providers: [
    FilesService,
    {
      provide: FILE_STORAGE,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig): FileStorage => new LocalFileStorage(config.filesDir),
    },
  ],
})
export class FilesModule {}
