import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import { Caller, type RequestCaller } from '../common/caller.decorator.js';
import { SubjectsService } from './subjects.service.js';
import {
  parseSubjectClosure,
  parseSubjectDecision,
  parseSubjectListQuery,
  parseSubjectWrite,
  type SubjectHistoryResponse,
  type SubjectListResponse,
  type SubjectResponse,
} from './subjects.types.js';

/** Routes de gestion des sujets de PFE (`/api/v1/pfe-iris/subjects`). */
@Controller('pfe-iris/subjects')
export class SubjectsController {
  constructor(private readonly subjects: SubjectsService) {}

  @Get()
  @Roles('student', 'teacher', 'department-head', 'administration')
  list(
    @Caller() caller: RequestCaller,
    @Query() query: Record<string, unknown>,
  ): Promise<SubjectListResponse> {
    return this.subjects.list(caller, parseSubjectListQuery(query));
  }

  @Post()
  @Roles('teacher', 'department-head')
  create(@Caller() caller: RequestCaller, @Body() body: unknown): Promise<SubjectResponse> {
    return this.subjects.create(caller, parseSubjectWrite(body));
  }

  @Get(':id')
  @Roles('student', 'teacher', 'department-head', 'administration')
  getById(@Caller() caller: RequestCaller, @Param('id') id: string): Promise<SubjectResponse> {
    return this.subjects.getById(caller, id);
  }

  @Put(':id')
  @Roles('teacher', 'department-head')
  update(
    @Caller() caller: RequestCaller,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<SubjectResponse> {
    return this.subjects.update(caller, id, parseSubjectWrite(body));
  }

  @Post(':id/submission')
  @HttpCode(HttpStatus.OK)
  @Roles('teacher', 'department-head')
  submit(@Caller() caller: RequestCaller, @Param('id') id: string): Promise<SubjectResponse> {
    return this.subjects.submit(caller, id);
  }

  @Post(':id/review')
  @HttpCode(HttpStatus.OK)
  @Roles('administration')
  review(@Caller() caller: RequestCaller, @Param('id') id: string): Promise<SubjectResponse> {
    return this.subjects.review(caller, id);
  }

  @Post(':id/decision')
  @HttpCode(HttpStatus.OK)
  @Roles('administration')
  decide(
    @Caller() caller: RequestCaller,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<SubjectResponse> {
    return this.subjects.decide(caller, id, parseSubjectDecision(body));
  }

  @Post(':id/closure')
  @HttpCode(HttpStatus.OK)
  @Roles('administration')
  close(
    @Caller() caller: RequestCaller,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<SubjectResponse> {
    return this.subjects.close(caller, id, parseSubjectClosure(body));
  }

  @Get(':id/history')
  @Roles('teacher', 'department-head', 'administration')
  history(
    @Caller() caller: RequestCaller,
    @Param('id') id: string,
  ): Promise<SubjectHistoryResponse> {
    return this.subjects.getHistory(caller, id);
  }
}
