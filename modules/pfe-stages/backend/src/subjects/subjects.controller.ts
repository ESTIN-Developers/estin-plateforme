import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import { CurrentCaller, type Caller } from '../common/caller.js';
import { SubjectsService, type SubjectQuery } from './subjects.service.js';

const QUERY_FIELDS = [
  'q',
  'technology',
  'domain',
  'status',
  'specialty',
  'supervisorId',
  'academicYear',
] as const;

/** Un paramètre répété (`?q=a&q=b`) arrive en tableau : il est ignoré. */
function readQuery(raw: Record<string, unknown>): SubjectQuery {
  const query: SubjectQuery = {};
  for (const field of QUERY_FIELDS) {
    const value = raw[field];
    if (typeof value === 'string') query[field] = value;
  }
  return query;
}

@Controller('pfe-stages/subjects')
export class SubjectsController {
  constructor(private readonly subjects: SubjectsService) {}

  @Roles('student', 'teacher', 'department-head', 'administration')
  @Get()
  async list(@CurrentCaller() caller: Caller, @Query() query: Record<string, unknown>) {
    return { items: await this.subjects.list(caller, readQuery(query)) };
  }

  @Roles('teacher', 'department-head')
  @Post()
  create(@CurrentCaller() caller: Caller, @Body() body: unknown) {
    return this.subjects.create(caller, body);
  }

  @Roles('teacher', 'department-head')
  @Get('quota')
  quota(@CurrentCaller() caller: Caller) {
    return this.subjects.quota(caller);
  }

  @Roles('student', 'teacher', 'department-head', 'administration')
  @Get(':id')
  get(@CurrentCaller() caller: Caller, @Param('id') id: string) {
    return this.subjects.get(caller, id);
  }

  @Roles('teacher', 'department-head')
  @Put(':id')
  update(@CurrentCaller() caller: Caller, @Param('id') id: string, @Body() body: unknown) {
    return this.subjects.update(caller, id, body);
  }

  @Roles('teacher', 'department-head')
  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentCaller() caller: Caller, @Param('id') id: string) {
    return this.subjects.remove(caller, id);
  }

  @Roles('teacher', 'department-head', 'administration')
  @Get(':id/events')
  async events(@CurrentCaller() caller: Caller, @Param('id') id: string) {
    return { items: await this.subjects.events(caller, id) };
  }

  @Roles('teacher', 'department-head')
  @Post(':id/submission')
  @HttpCode(200)
  submit(@CurrentCaller() caller: Caller, @Param('id') id: string) {
    return this.subjects.submit(caller, id);
  }

  @Roles('administration')
  @Post(':id/review')
  @HttpCode(200)
  startReview(@CurrentCaller() caller: Caller, @Param('id') id: string) {
    return this.subjects.startReview(caller, id);
  }

  @Roles('administration')
  @Post(':id/decision')
  @HttpCode(200)
  decide(@CurrentCaller() caller: Caller, @Param('id') id: string, @Body() body: unknown) {
    return this.subjects.decide(caller, id, body);
  }

  @Roles('teacher', 'department-head')
  @Post(':id/reuse')
  reuse(@CurrentCaller() caller: Caller, @Param('id') id: string) {
    return this.subjects.reuse(caller, id);
  }
}
