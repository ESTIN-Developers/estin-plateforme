import {
  Controller,
  Get,
  Injectable,
  Param,
  Post,
  UploadedFile,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import { CurrentCaller, type Caller } from '../common/caller.js';
import { ReceivesPdf, uploadRequest, type UploadedPdf } from '../storage/pdf-upload.js';
import { PrivateDownload } from '../storage/pdf-version.js';
import { DefenseReportsService } from './defense-reports.service.js';

@Injectable()
class ReportUploadGuard implements CanActivate {
  constructor(private readonly reports: DefenseReportsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { caller, params } = uploadRequest<{ id: string }>(context);
    await this.reports.assertMayUpload(caller, params.id);
    return true;
  }
}

@Roles('student', 'teacher', 'department-head', 'administration')
@Controller('pfe-stages/defenses/:id/reports')
export class DefenseReportsController {
  constructor(private readonly reports: DefenseReportsService) {}

  @Get()
  async versions(@CurrentCaller() caller: Caller, @Param('id') id: string) {
    return { items: await this.reports.versions(caller, id) };
  }

  @Roles('teacher', 'department-head')
  @Post()
  @ReceivesPdf(ReportUploadGuard)
  upload(
    @CurrentCaller() caller: Caller,
    @Param('id') id: string,
    @UploadedFile() file: UploadedPdf | undefined,
  ) {
    return this.reports.upload(caller, id, file);
  }

  @Get(':versionId/content')
  @PrivateDownload()
  content(
    @CurrentCaller() caller: Caller,
    @Param('id') id: string,
    @Param('versionId') versionId: string,
  ) {
    return this.reports.content(caller, id, versionId);
  }
}
