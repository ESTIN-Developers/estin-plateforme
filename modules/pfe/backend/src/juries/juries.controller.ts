import { Body, Controller, Get, Inject, Param, Put } from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import { toActor } from '../common/current-actor.js';
import { BodyPipe } from '../common/validation.js';
import type { DefenseDetailView } from '../defenses/defenses.dto.js';
import { DefensesService } from '../defenses/defenses.service.js';
import {
  JURY_ELIGIBILITY_RULES,
  teacherIdPipe,
  type JuryEligibilityInput,
  type JuryEligibilityView,
} from './juries.dto.js';
import { JuriesService } from './juries.service.js';

/**
 * Jurys de soutenance (tag `juries` du contrat) : les soutenances où l'enseignant connecté siège, et
 * l'éligibilité des enseignants aux jurys. Les chemins fixes (`mine`, `eligibility`) sont déclarés
 * avant les chemins `eligibility/:teacherId`.
 */
@Controller('pfe/juries')
export class JuriesController {
  constructor(
    @Inject(JuriesService) private readonly juries: JuriesService,
    @Inject(DefensesService) private readonly defenses: DefensesService,
  ) {}

  /** listMyJuries */
  @Roles('teacher', 'department-head')
  @Get('mine')
  listMine(@CurrentUser() user: AuthenticatedUser): Promise<{ data: DefenseDetailView[] }> {
    return this.defenses.listMine(toActor(user));
  }

  /** listJuryEligibility */
  @Roles('administration')
  @Get('eligibility')
  listEligibility(): Promise<{ data: JuryEligibilityView[] }> {
    return this.juries.listEligibility();
  }

  /** setJuryEligibility */
  @Roles('administration')
  @Put('eligibility/:teacherId')
  setEligibility(
    @CurrentUser() user: AuthenticatedUser,
    @Param('teacherId', teacherIdPipe()) teacherId: string,
    @Body(new BodyPipe(JURY_ELIGIBILITY_RULES)) input: JuryEligibilityInput,
  ): Promise<JuryEligibilityView> {
    return this.juries.setEligibility(toActor(user), teacherId, input);
  }
}
