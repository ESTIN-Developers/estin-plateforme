import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import { Caller, type RequestCaller } from '../common/caller.decorator.js';
import { ApplicationsService } from './applications.service.js';
import {
  parseApplicationCreate,
  parseApplicationDecision,
  parseApplicationListQuery,
  type ApplicationListResponse,
  type ApplicationResponse,
} from './applications.types.js';

/** Routes de gestion des candidatures (`/api/v1/pfe-iris/applications` et sous-ressource sujet). */
@Controller('pfe-iris')
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  @Get('applications')
  @Roles('student', 'teacher', 'department-head', 'administration')
  list(
    @Caller() caller: RequestCaller,
    @Query() query: Record<string, unknown>,
  ): Promise<ApplicationListResponse> {
    return this.applications.list(caller, parseApplicationListQuery(query));
  }

  @Post('subjects/:id/applications')
  @Roles('student')
  create(
    @Caller() caller: RequestCaller,
    @Param('id') subjectId: string,
    @Body() body: unknown,
  ): Promise<ApplicationResponse> {
    return this.applications.create(caller, subjectId, parseApplicationCreate(body));
  }

  @Post('applications/:id/withdrawal')
  @HttpCode(HttpStatus.OK)
  @Roles('student')
  withdraw(@Caller() caller: RequestCaller, @Param('id') id: string): Promise<ApplicationResponse> {
    return this.applications.withdraw(caller, id);
  }

  @Post('applications/:id/decision')
  @HttpCode(HttpStatus.OK)
  @Roles('teacher', 'department-head')
  decide(
    @Caller() caller: RequestCaller,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<ApplicationResponse> {
    return this.applications.decide(caller, id, parseApplicationDecision(body));
  }
}
