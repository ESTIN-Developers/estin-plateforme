import {
  Controller,
  Get,
  Injectable,
  Param,
  Post,
  Query,
  UploadedFile,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import { CurrentCaller, type Caller } from '../common/caller.js';
import { ReceivesPdf, uploadRequest, type UploadedPdf } from '../storage/pdf-upload.js';
import { PrivateDownload } from '../storage/pdf-version.js';
import { DocumentsService } from './documents.service.js';

@Injectable()
class DocumentUploadGuard implements CanActivate {
  constructor(private readonly documents: DocumentsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { caller, params } = uploadRequest<{ id: string; type: string }>(context);
    await this.documents.assertMayUpload(caller, params.id, params.type);
    return true;
  }
}

@Roles('student', 'teacher', 'department-head', 'administration')
@Controller('pfe-stages/files')
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get()
  async list(@CurrentCaller() caller: Caller, @Query('status') status: unknown) {
    // Un paramètre répété arrive en tableau : il est ignoré.
    const filter = typeof status === 'string' ? status : undefined;
    return { items: await this.documents.list(caller, filter) };
  }

  @Get(':id')
  get(@CurrentCaller() caller: Caller, @Param('id') id: string) {
    return this.documents.get(caller, id);
  }

  @Roles('student', 'teacher', 'department-head')
  @Post(':id/documents/:type')
  @ReceivesPdf(DocumentUploadGuard)
  upload(
    @CurrentCaller() caller: Caller,
    @Param('id') id: string,
    @Param('type') type: string,
    @UploadedFile() file: UploadedPdf | undefined,
  ) {
    return this.documents.upload(caller, id, type, file);
  }

  @Get(':id/documents/:type/versions')
  async versions(
    @CurrentCaller() caller: Caller,
    @Param('id') id: string,
    @Param('type') type: string,
  ) {
    return { items: await this.documents.versions(caller, id, type) };
  }

  @Get(':id/versions/:versionId/content')
  @PrivateDownload()
  content(
    @CurrentCaller() caller: Caller,
    @Param('id') id: string,
    @Param('versionId') versionId: string,
  ) {
    return this.documents.content(caller, id, versionId);
  }
}
