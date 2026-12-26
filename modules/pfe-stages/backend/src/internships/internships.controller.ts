import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import { CurrentCaller, type Caller } from '../common/caller.js';
import { InternshipsService, type InternshipQuery } from './internships.service.js';

/** Un paramètre répété (`?status=a&status=b`) arrive en tableau : il est ignoré. */
function readQuery({ status, academicYear }: Record<string, unknown>): InternshipQuery {
  return {
    ...(typeof status === 'string' ? { status } : {}),
    ...(typeof academicYear === 'string' ? { academicYear } : {}),
  };
}

@Controller('pfe-stages/internships')
export class InternshipsController {
  constructor(private readonly internships: InternshipsService) {}

  @Roles('student', 'teacher', 'department-head', 'administration')
  @Get()
  async list(@CurrentCaller() caller: Caller, @Query() query: Record<string, unknown>) {
    return { items: await this.internships.list(caller, readQuery(query)) };
  }

  @Roles('student')
  @Post()
  declare(@CurrentCaller() caller: Caller, @Body() body: unknown) {
    return this.internships.declare(caller, body);
  }

  @Roles('student', 'teacher', 'department-head', 'administration')
  @Get(':id')
  get(@CurrentCaller() caller: Caller, @Param('id') id: string) {
    return this.internships.get(caller, id);
  }

  @Roles('student')
  @Put(':id')
  update(@CurrentCaller() caller: Caller, @Param('id') id: string, @Body() body: unknown) {
    return this.internships.update(caller, id, body);
  }

  @Roles('student')
  @Post(':id/withdrawal')
  @HttpCode(200)
  withdraw(@CurrentCaller() caller: Caller, @Param('id') id: string) {
    return this.internships.withdraw(caller, id);
  }

  @Roles('administration')
  @Post(':id/decision')
  @HttpCode(200)
  decide(@CurrentCaller() caller: Caller, @Param('id') id: string, @Body() body: unknown) {
    return this.internships.decide(caller, id, body);
  }
}
