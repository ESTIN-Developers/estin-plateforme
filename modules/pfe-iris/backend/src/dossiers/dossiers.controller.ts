import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Roles } from '@estin/identity-auth';
import { Caller, type RequestCaller } from '../common/caller.decorator.js';
import { loadConfig } from '../common/config.js';
import { DossiersService } from './dossiers.service.js';
import {
  parseDocumentType,
  parseDossierListQuery,
  type DocumentVersionResponse,
  type DossierHistoryResponse,
  type DossierListResponse,
  type DossierResponse,
  type UploadedMultipartFile,
} from './dossiers.types.js';

/** Limite Multer légèrement supérieure à `maxFileBytes` pour laisser `StorageService` renvoyer `PFE_IRIS_FILE_TOO_LARGE`. */
const MULTER_LIMIT_BYTES = loadConfig().maxFileBytes + 2 * 1024 * 1024;

/** Routes de gestion des dossiers et documents PDF (`/api/v1/pfe-iris/dossiers`…). */
@Controller('pfe-iris')
export class DossiersController {
  constructor(private readonly dossiers: DossiersService) {}

  @Get('dossiers')
  @Roles('student', 'teacher', 'department-head', 'administration')
  list(
    @Caller() caller: RequestCaller,
    @Query() query: Record<string, unknown>,
  ): Promise<DossierListResponse> {
    return this.dossiers.list(caller, parseDossierListQuery(query));
  }

  @Get('dossiers/:id')
  @Roles('student', 'teacher', 'department-head', 'administration')
  getById(@Caller() caller: RequestCaller, @Param('id') id: string): Promise<DossierResponse> {
    return this.dossiers.getById(caller, id);
  }

  @Get('dossiers/:id/history')
  @Roles('administration')
  history(@Param('id') id: string): Promise<DossierHistoryResponse> {
    return this.dossiers.getHistory(id);
  }

  @Post('dossiers/:id/documents')
  @Roles('student', 'teacher', 'department-head')
  @UseInterceptors(
    FileInterceptor('file', {
      defParamCharset: 'utf8',
      limits: { fileSize: MULTER_LIMIT_BYTES, files: 1 },
    }),
  )
  uploadDocument(
    @Caller() caller: RequestCaller,
    @Param('id') id: string,
    @Body('type') rawType: unknown,
    @UploadedFile() file: UploadedMultipartFile | undefined,
  ): Promise<DocumentVersionResponse> {
    return this.dossiers.uploadDocument(caller, id, parseDocumentType(rawType), file);
  }

  @Get('document-versions/:versionId/content')
  @Roles('student', 'teacher', 'department-head', 'administration')
  async downloadVersion(
    @Caller() caller: RequestCaller,
    @Param('versionId') versionId: string,
    @Res({ passthrough: true }) res: { setHeader(name: string, value: string): void },
  ): Promise<StreamableFile> {
    const { stream, fileName } = await this.dossiers.openVersionContent(caller, versionId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(stream, {
      type: 'application/pdf',
      disposition: `inline; filename="${fileName.replace(/"/g, '')}"`,
    });
  }
}
