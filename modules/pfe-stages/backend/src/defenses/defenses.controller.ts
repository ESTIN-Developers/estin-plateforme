import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import { CurrentCaller, type Caller } from '../common/caller.js';
import { DefensesService } from './defenses.service.js';
import { ProposalService } from './proposal.service.js';
import { SchedulingService } from './scheduling.service.js';

@Controller('pfe-stages/defenses')
export class DefensesController {
  constructor(
    private readonly defenses: DefensesService,
    private readonly scheduling: SchedulingService,
    private readonly proposals: ProposalService,
  ) {}

  @Roles('student', 'teacher', 'department-head', 'administration')
  @Get()
  async list(@CurrentCaller() caller: Caller, @Query('status') status: unknown) {
    // Un paramètre répété arrive en tableau : il est ignoré.
    const wanted = typeof status === 'string' ? status : undefined;
    return { items: await this.defenses.list(caller, wanted) };
  }

  @Roles('administration')
  @Post()
  schedule(@CurrentCaller() caller: Caller, @Body() body: unknown) {
    return this.scheduling.schedule(caller, body);
  }

  @Roles('administration')
  @Post('proposal')
  @HttpCode(200)
  propose(@CurrentCaller() caller: Caller, @Body() body: unknown) {
    return this.proposals.propose(caller, body);
  }

  @Roles('student', 'teacher', 'department-head', 'administration')
  @Get(':id')
  get(@CurrentCaller() caller: Caller, @Param('id') id: string) {
    return this.defenses.get(caller, id);
  }

  @Roles('administration')
  @Put(':id')
  reschedule(@CurrentCaller() caller: Caller, @Param('id') id: string, @Body() body: unknown) {
    return this.scheduling.reschedule(caller, id, body);
  }

  @Roles('administration')
  @Delete(':id')
  @HttpCode(204)
  unschedule(@CurrentCaller() caller: Caller, @Param('id') id: string) {
    return this.scheduling.unschedule(caller, id);
  }

  @Roles('teacher', 'department-head', 'administration')
  @Post(':id/holding')
  @HttpCode(200)
  hold(@CurrentCaller() caller: Caller, @Param('id') id: string) {
    return this.defenses.hold(caller, id);
  }

  @Roles('administration')
  @Post(':id/archiving')
  @HttpCode(200)
  archive(@CurrentCaller() caller: Caller, @Param('id') id: string) {
    return this.defenses.archive(caller, id);
  }
}
