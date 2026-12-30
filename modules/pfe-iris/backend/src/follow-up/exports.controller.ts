import { Controller, Get, Param, Query, Res, StreamableFile } from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import { Caller, type RequestCaller } from '../common/caller.decorator.js';
import { ExportsService } from './exports.service.js';
import { parseExportQuery, parseExportReportType } from './exports.types.js';

/** Export XLSX/PDF des rapports filtrés (`/api/v1/pfe-iris/exports/:reportType`). */
@Controller('pfe-iris/exports')
export class ExportsController {
  constructor(private readonly exportsService: ExportsService) {}

  @Get(':reportType')
  @Roles('administration')
  async exportReport(
    @Caller() caller: RequestCaller,
    @Param('reportType') rawReportType: string,
    @Query() query: Record<string, unknown>,
    @Res({ passthrough: true }) res: { setHeader(name: string, value: string): void },
  ): Promise<StreamableFile> {
    const reportType = parseExportReportType(rawReportType);
    const parsedQuery = parseExportQuery(reportType, query);
    const { buffer, contentType, fileName } = await this.exportsService.exportReport(
      caller,
      reportType,
      parsedQuery,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(buffer, {
      type: contentType,
      disposition: `attachment; filename="${fileName}"`,
    });
  }
}
