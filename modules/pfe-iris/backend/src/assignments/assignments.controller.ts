import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import { Caller, type RequestCaller } from '../common/caller.decorator.js';
import { AssignmentsService } from './assignments.service.js';
import {
  parseAssignmentCancel,
  parseAssignmentCreate,
  parseAssignmentListQuery,
  type AssignmentListResponse,
  type AssignmentResponse,
} from './assignments.types.js';

/** Routes de gestion des affectations (`/api/v1/pfe-iris/assignments`). */
@Controller('pfe-iris/assignments')
export class AssignmentsController {
  constructor(private readonly assignments: AssignmentsService) {}

  @Get()
  @Roles('student', 'teacher', 'department-head', 'administration')
  list(
    @Caller() caller: RequestCaller,
    @Query() query: Record<string, unknown>,
  ): Promise<AssignmentListResponse> {
    return this.assignments.list(caller, parseAssignmentListQuery(query));
  }

  @Post()
  @Roles('teacher', 'department-head')
  create(@Caller() caller: RequestCaller, @Body() body: unknown): Promise<AssignmentResponse> {
    return this.assignments.create(caller, parseAssignmentCreate(body));
  }

  @Post(':id/cancellation')
  @HttpCode(HttpStatus.OK)
  @Roles('administration')
  cancel(
    @Caller() caller: RequestCaller,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<AssignmentResponse> {
    return this.assignments.cancel(caller, id, parseAssignmentCancel(body));
  }
}
