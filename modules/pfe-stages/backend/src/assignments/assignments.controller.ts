import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import { CurrentCaller, type Caller } from '../common/caller.js';
import { validationFailed } from '../common/errors.js';
import { AssignmentsService } from './assignments.service.js';

function readIncludeCancelled(value: unknown): boolean {
  if (value === undefined || value === '' || value === 'false') return false;
  if (value === 'true') return true;
  throw validationFailed([
    { path: 'query.includeCancelled', rule: 'NOT_ALLOWED', message: 'Ce filtre est invalide.' },
  ]);
}

@Controller('pfe-stages/assignments')
export class AssignmentsController {
  constructor(private readonly assignments: AssignmentsService) {}

  @Roles('student', 'teacher', 'department-head', 'administration')
  @Get()
  async list(@CurrentCaller() caller: Caller, @Query('includeCancelled') include: unknown) {
    return { items: await this.assignments.list(caller, readIncludeCancelled(include)) };
  }

  @Roles('teacher', 'department-head')
  @Post()
  accept(@CurrentCaller() caller: Caller, @Body() body: unknown) {
    return this.assignments.accept(caller, body);
  }

  @Roles('administration')
  @Post(':id/cancellation')
  @HttpCode(200)
  cancel(@CurrentCaller() caller: Caller, @Param('id') id: string, @Body() body: unknown) {
    return this.assignments.cancel(caller, id, body);
  }

  @Roles('administration')
  @Post(':id/change')
  @HttpCode(200)
  change(@CurrentCaller() caller: Caller, @Param('id') id: string, @Body() body: unknown) {
    return this.assignments.change(caller, id, body);
  }
}
