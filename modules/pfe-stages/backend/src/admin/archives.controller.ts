import { Controller, Get, Param, Query } from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import { CurrentCaller, type Caller } from '../common/caller.js';
import { PrivateDownload } from '../storage/pdf-version.js';
import { ARCHIVE_FILTERS, ArchivesService } from './archives.service.js';
import { textParams } from './filters.js';

@Roles('administration')
@Controller('pfe-stages/archives')
export class ArchivesController {
  constructor(private readonly archives: ArchivesService) {}

  @Get()
  async list(@CurrentCaller() caller: Caller, @Query() query: Record<string, unknown>) {
    return { items: await this.archives.list(caller, textParams(query, ARCHIVE_FILTERS)) };
  }

  @Get(':defenseId/content')
  @PrivateDownload()
  content(@CurrentCaller() caller: Caller, @Param('defenseId') defenseId: string) {
    return this.archives.content(caller, defenseId);
  }
}
