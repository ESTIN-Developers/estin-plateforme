import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import type { ActivityEntryView } from '../activity-log/activity-log.service.js';
import { toActor } from '../common/current-actor.js';
import { BodyPipe, QueryPipe } from '../common/validation.js';
import {
  CATALOG_QUERY_RULES,
  CHANGE_REQUEST_RULES,
  REJECTION_RULES,
  REVIEW_QUERY_RULES,
  SUBJECT_INPUT_RULES,
  subjectRefPipe,
  type CatalogQuery,
  type ChangeRequestInput,
  type CheckView,
  type EligibilityView,
  type RejectionInput,
  type ReviewQuery,
  type SubjectInput,
  type SubjectPage,
  type SubjectSummaryView,
  type SubjectView,
} from './subjects.dto.js';
import { SubjectsService } from './subjects.service.js';

/**
 * Sujets proposés, vérifiés et publiés (tag `subjects` du contrat).
 * Les chemins fixes (`catalog`, `catalog/domains`, `mine`) sont déclarés avant les chemins `:ref`.
 * Enseignant : rôles `teacher` et `department-head` (un chef de département est aussi enseignant).
 */
@Controller('pfe/subjects')
export class SubjectsController {
  constructor(@Inject(SubjectsService) private readonly subjects: SubjectsService) {}

  /** listSubjectsForReview */
  @Roles('administration')
  @Get()
  listForReview(
    @Query(new QueryPipe(REVIEW_QUERY_RULES)) query: ReviewQuery,
  ): Promise<SubjectPage> {
    return this.subjects.listForReview(query);
  }

  /** createSubject */
  @Roles('teacher', 'department-head')
  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new BodyPipe(SUBJECT_INPUT_RULES)) input: SubjectInput,
  ): Promise<SubjectView> {
    return this.subjects.create(toActor(user), input);
  }

  /** listCatalogSubjects */
  @Roles('student', 'teacher', 'department-head', 'administration')
  @Get('catalog')
  listCatalog(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new QueryPipe(CATALOG_QUERY_RULES)) query: CatalogQuery,
  ): Promise<SubjectPage> {
    return this.subjects.listCatalog(toActor(user), query);
  }

  /** listCatalogDomains */
  @Roles('student', 'teacher', 'department-head', 'administration')
  @Get('catalog/domains')
  listCatalogDomains(@CurrentUser() user: AuthenticatedUser): Promise<{ data: string[] }> {
    return this.subjects.listCatalogDomains(toActor(user));
  }

  /** listMySubjects */
  @Roles('teacher', 'department-head')
  @Get('mine')
  listMine(@CurrentUser() user: AuthenticatedUser): Promise<{ data: SubjectSummaryView[] }> {
    return this.subjects.listMine(toActor(user));
  }

  /** getSubject */
  @Roles('student', 'teacher', 'department-head', 'administration')
  @Get(':ref')
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('ref', subjectRefPipe()) ref: string,
  ): Promise<SubjectView> {
    return this.subjects.get(toActor(user), ref);
  }

  /** updateSubject */
  @Roles('teacher', 'department-head')
  @Patch(':ref')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('ref', subjectRefPipe()) ref: string,
    @Body(new BodyPipe(SUBJECT_INPUT_RULES)) input: SubjectInput,
  ): Promise<SubjectView> {
    return this.subjects.update(toActor(user), ref, input);
  }

  /** deleteSubject */
  @Roles('teacher', 'department-head')
  @Delete(':ref')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('ref', subjectRefPipe()) ref: string,
  ): Promise<void> {
    await this.subjects.remove(toActor(user), ref);
  }

  /** listSubjectChecks */
  @Roles('administration')
  @Get(':ref/checks')
  listChecks(@Param('ref', subjectRefPipe()) ref: string): Promise<{ data: CheckView[] }> {
    return this.subjects.listChecks(ref);
  }

  /** listSubjectHistory */
  @Roles('teacher', 'department-head', 'administration')
  @Get(':ref/history')
  history(
    @CurrentUser() user: AuthenticatedUser,
    @Param('ref', subjectRefPipe()) ref: string,
  ): Promise<{ data: ActivityEntryView[] }> {
    return this.subjects.history(toActor(user), ref);
  }

  /** getSubjectEligibility */
  @Roles('student')
  @Get(':ref/eligibility')
  eligibility(
    @CurrentUser() user: AuthenticatedUser,
    @Param('ref', subjectRefPipe()) ref: string,
  ): Promise<EligibilityView> {
    return this.subjects.eligibility(toActor(user), ref);
  }

  /** submitSubject */
  @Roles('teacher', 'department-head')
  @Post(':ref/submission')
  @HttpCode(200)
  submit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('ref', subjectRefPipe()) ref: string,
  ): Promise<SubjectView> {
    return this.subjects.submit(toActor(user), ref);
  }

  /** startSubjectReview */
  @Roles('administration')
  @Post(':ref/review')
  @HttpCode(200)
  startReview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('ref', subjectRefPipe()) ref: string,
  ): Promise<SubjectView> {
    return this.subjects.startReview(toActor(user), ref);
  }

  /** validateSubject */
  @Roles('administration')
  @Post(':ref/validation')
  @HttpCode(200)
  validate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('ref', subjectRefPipe()) ref: string,
  ): Promise<SubjectView> {
    return this.subjects.validate(toActor(user), ref);
  }

  /** requestSubjectChanges */
  @Roles('administration')
  @Post(':ref/change-request')
  @HttpCode(200)
  requestChanges(
    @CurrentUser() user: AuthenticatedUser,
    @Param('ref', subjectRefPipe()) ref: string,
    @Body(new BodyPipe(CHANGE_REQUEST_RULES)) input: ChangeRequestInput,
  ): Promise<SubjectView> {
    return this.subjects.requestChanges(toActor(user), ref, input);
  }

  /** rejectSubject */
  @Roles('administration')
  @Post(':ref/rejection')
  @HttpCode(200)
  reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('ref', subjectRefPipe()) ref: string,
    @Body(new BodyPipe(REJECTION_RULES)) input: RejectionInput,
  ): Promise<SubjectView> {
    return this.subjects.reject(toActor(user), ref, input);
  }

  /** closeSubject */
  @Roles('teacher', 'department-head', 'administration')
  @Post(':ref/closure')
  @HttpCode(204)
  async close(
    @CurrentUser() user: AuthenticatedUser,
    @Param('ref', subjectRefPipe()) ref: string,
  ): Promise<void> {
    await this.subjects.close(toActor(user), ref);
  }
}
