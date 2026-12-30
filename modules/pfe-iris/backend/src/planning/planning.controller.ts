import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import { Caller, type RequestCaller } from '../common/caller.decorator.js';
import { PlanningService } from './planning.service.js';
import {
  parseEligibleFlag,
  parsePaginationQuery,
  parseTeacherEligibility,
  parseTeacherUnavailabilityWrite,
  parseTimeSlotWrite,
  type TeacherEligibilityResponse,
  type TeacherUnavailabilityResponse,
  type TimeSlotListResponse,
  type TimeSlotResponse,
} from './planning.types.js';

/** Routes de planification (créneaux, éligibilité jury, indisponibilités). */
@Controller('pfe-iris')
export class PlanningController {
  constructor(private readonly planning: PlanningService) {}

  @Get('time-slots')
  @Roles('administration')
  listTimeSlots(@Query() query: Record<string, unknown>): Promise<TimeSlotListResponse> {
    const { page, pageSize } = parsePaginationQuery(query);
    return this.planning.listTimeSlots(page, pageSize);
  }

  @Post('time-slots')
  @Roles('administration')
  createTimeSlot(
    @Caller() caller: RequestCaller,
    @Body() body: unknown,
  ): Promise<TimeSlotResponse> {
    return this.planning.createTimeSlot(caller, parseTimeSlotWrite(body));
  }

  @Put('time-slots/:id')
  @Roles('administration')
  updateTimeSlot(
    @Caller() caller: RequestCaller,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<TimeSlotResponse> {
    return this.planning.updateTimeSlot(caller, id, parseTimeSlotWrite(body));
  }

  @Get('teacher-eligibilities')
  @Roles('administration')
  listEligibilities(): Promise<{ data: TeacherEligibilityResponse[] }> {
    return this.planning.listEligibilities();
  }

  @Post('teacher-eligibilities')
  @Roles('administration')
  createEligibility(
    @Caller() caller: RequestCaller,
    @Body() body: unknown,
  ): Promise<TeacherEligibilityResponse> {
    return this.planning.createEligibility(caller, parseTeacherEligibility(body));
  }

  @Put('teacher-eligibilities/:teacherId')
  @Roles('administration')
  upsertEligibility(
    @Caller() caller: RequestCaller,
    @Param('teacherId') teacherId: string,
    @Body() body: unknown,
  ): Promise<TeacherEligibilityResponse> {
    return this.planning.upsertEligibility(caller, teacherId, parseEligibleFlag(body));
  }

  @Get('teacher-unavailabilities')
  @Roles('administration')
  listUnavailabilities(
    @Query('teacherId') teacherId?: string,
  ): Promise<{ data: TeacherUnavailabilityResponse[] }> {
    return this.planning.listUnavailabilities(teacherId);
  }

  @Post('teacher-unavailabilities')
  @Roles('administration')
  createUnavailability(
    @Caller() caller: RequestCaller,
    @Body() body: unknown,
  ): Promise<TeacherUnavailabilityResponse> {
    return this.planning.createUnavailability(caller, parseTeacherUnavailabilityWrite(body));
  }

  @Put('teacher-unavailabilities/:id')
  @Roles('administration')
  updateUnavailability(
    @Caller() caller: RequestCaller,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<TeacherUnavailabilityResponse> {
    return this.planning.updateUnavailability(caller, id, parseTeacherUnavailabilityWrite(body));
  }
}
