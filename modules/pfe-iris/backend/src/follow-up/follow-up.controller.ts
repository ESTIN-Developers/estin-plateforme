import { Controller, Get, Param, Query } from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import { Caller, type RequestCaller } from '../common/caller.decorator.js';
import { FollowUpService } from './follow-up.service.js';
import {
  parseUnassignedStudentsQuery,
  type StudentSummaryResponse,
  type UnassignedStudentsResponse,
} from './follow-up.types.js';

/** Routes de suivi administratif (`/api/v1/pfe-iris/unassigned-students`, `/students/:studentId/summary`). */
@Controller('pfe-iris')
export class FollowUpController {
  constructor(private readonly followUp: FollowUpService) {}

  @Get('unassigned-students')
  @Roles('administration')
  listUnassigned(
    @Caller() caller: RequestCaller,
    @Query() query: Record<string, unknown>,
  ): Promise<UnassignedStudentsResponse> {
    return this.followUp.listUnassignedStudents(caller, parseUnassignedStudentsQuery(query));
  }

  @Get('students/:studentId/summary')
  @Roles('administration')
  getStudentSummary(
    @Caller() caller: RequestCaller,
    @Param('studentId') studentId: string,
  ): Promise<StudentSummaryResponse> {
    return this.followUp.getStudentSummary(caller, studentId);
  }
}
