import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import { CurrentCaller, type Caller } from '../common/caller.js';
import { ApplicationsService, type ApplicationQuery } from './applications.service.js';

/** Un paramètre répété arrive en tableau : il est ignoré. */
function readQuery({ status, subjectId }: Record<string, unknown>): ApplicationQuery {
  return {
    ...(typeof status === 'string' ? { status } : {}),
    ...(typeof subjectId === 'string' ? { subjectId } : {}),
  };
}

@Controller('pfe-stages/applications')
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  @Roles('student', 'teacher', 'department-head', 'administration')
  @Get()
  async list(@CurrentCaller() caller: Caller, @Query() query: Record<string, unknown>) {
    return { items: await this.applications.list(caller, readQuery(query)) };
  }

  @Roles('student')
  @Post()
  apply(@CurrentCaller() caller: Caller, @Body() body: unknown) {
    return this.applications.apply(caller, body);
  }

  @Roles('student', 'teacher', 'department-head', 'administration')
  @Get('settings')
  settings() {
    return this.applications.settings();
  }

  @Roles('administration')
  @Put('settings')
  saveSettings(@CurrentCaller() caller: Caller, @Body() body: unknown) {
    return this.applications.saveSettings(caller, body);
  }

  @Roles('student', 'teacher', 'department-head', 'administration')
  @Get(':id')
  get(@CurrentCaller() caller: Caller, @Param('id') id: string) {
    return this.applications.get(caller, id);
  }

  @Roles('student')
  @Post(':id/withdrawal')
  @HttpCode(200)
  withdraw(@CurrentCaller() caller: Caller, @Param('id') id: string) {
    return this.applications.withdraw(caller, id);
  }

  @Roles('teacher', 'department-head')
  @Post(':id/rejection')
  @HttpCode(200)
  reject(@CurrentCaller() caller: Caller, @Param('id') id: string, @Body() body: unknown) {
    return this.applications.reject(caller, id, body);
  }
}
