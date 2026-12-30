import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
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
import type { UploadedMultipartFile } from '../dossiers/dossiers.types.js';
import { DefensesService } from './defenses.service.js';
import {
  parseDefenseCancel,
  parseDefenseListQuery,
  parseDefenseWrite,
  type DefenseCheckResponse,
  type DefenseListResponse,
  type DefenseReportListResponse,
  type DefenseReportVersionResponse,
  type DefenseResponse,
} from './defenses.types.js';

const MULTER_LIMIT_BYTES = loadConfig().maxFileBytes + 2 * 1024 * 1024;

/** Routes de programmation et cycle de vie des soutenances (`/api/v1/pfe-iris/defenses`). */
@Controller('pfe-iris/defenses')
export class DefensesController {
  constructor(private readonly defenses: DefensesService) {}

  @Get()
  @Roles('student', 'teacher', 'department-head', 'administration')
  list(
    @Caller() caller: RequestCaller,
    @Query() query: Record<string, unknown>,
  ): Promise<DefenseListResponse> {
    return this.defenses.list(caller, parseDefenseListQuery(query));
  }

  @Post()
  @Roles('administration')
  schedule(@Caller() caller: RequestCaller, @Body() body: unknown): Promise<DefenseResponse> {
    return this.defenses.schedule(caller, parseDefenseWrite(body));
  }

  @Post('checks')
  @HttpCode(HttpStatus.OK)
  @Roles('administration')
  checks(@Body() body: unknown): Promise<DefenseCheckResponse> {
    return this.defenses.check(parseDefenseWrite(body));
  }

  @Get(':id')
  @Roles('student', 'teacher', 'department-head', 'administration')
  getById(@Caller() caller: RequestCaller, @Param('id') id: string): Promise<DefenseResponse> {
    return this.defenses.getById(caller, id);
  }

  @Put(':id')
  @Roles('administration')
  update(
    @Caller() caller: RequestCaller,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<DefenseResponse> {
    return this.defenses.update(caller, id, parseDefenseWrite(body));
  }

  @Post(':id/completion')
  @HttpCode(HttpStatus.OK)
  @Roles('administration')
  markHeld(@Caller() caller: RequestCaller, @Param('id') id: string): Promise<DefenseResponse> {
    return this.defenses.markHeld(caller, id);
  }

  @Post(':id/cancellation')
  @HttpCode(HttpStatus.OK)
  @Roles('administration')
  cancel(
    @Caller() caller: RequestCaller,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<DefenseResponse> {
    return this.defenses.cancel(caller, id, parseDefenseCancel(body));
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @Roles('administration')
  archive(@Caller() caller: RequestCaller, @Param('id') id: string): Promise<DefenseResponse> {
    return this.defenses.archive(caller, id);
  }

  @Get(':id/reports')
  @Roles('teacher', 'department-head', 'administration')
  listReports(
    @Caller() caller: RequestCaller,
    @Param('id') id: string,
  ): Promise<DefenseReportListResponse> {
    return this.defenses.listReports(caller, id);
  }

  @Post(':id/reports')
  @Roles('teacher', 'department-head', 'administration')
  @UseInterceptors(
    FileInterceptor('file', {
      defParamCharset: 'utf8',
      limits: { fileSize: MULTER_LIMIT_BYTES, files: 1 },
    }),
  )
  uploadReport(
    @Caller() caller: RequestCaller,
    @Param('id') id: string,
    @UploadedFile() file: UploadedMultipartFile | undefined,
  ): Promise<DefenseReportVersionResponse> {
    return this.defenses.uploadReport(caller, id, file);
  }
}

/** Téléchargement en flux des versions du rapport de soutenance (président ou admin uniquement). */
@Controller('pfe-iris/defense-reports')
export class DefenseReportsController {
  constructor(private readonly defenses: DefensesService) {}

  @Get(':versionId/content')
  @Roles('teacher', 'department-head', 'administration')
  async downloadReport(
    @Caller() caller: RequestCaller,
    @Param('versionId') versionId: string,
    @Res({ passthrough: true }) res: { setHeader(name: string, value: string): void },
  ): Promise<StreamableFile> {
    const { stream, fileName } = await this.defenses.openReportContent(caller, versionId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(stream, {
      type: 'application/pdf',
      disposition: `inline; filename="${fileName.replace(/"/g, '')}"`,
    });
  }
}
