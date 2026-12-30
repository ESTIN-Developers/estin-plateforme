import { Body, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { pageRule, type Page } from '../common/pagination.js';
import {
  BodyPipe,
  PersonIdPipe,
  QueryPipe,
  fieldError,
  rules,
  type Rules,
} from '../common/validation.js';
import { DirectoryClient, type Lookup, type PersonRef } from '../directory/directory.client.js';
import { Allow, LabController, Me, type CurrentLabMember } from '../lab/decorators.js';
import { ALL_LAB_ROLES } from '../lab/lab-roles.js';
import {
  MembersService,
  type MemberInput,
  type MemberPatch,
  type MemberView,
} from './members.service.js';

const roleRule = rules.oneOf(ALL_LAB_ROLES, 'Choisissez un rôle.');
const CREATE: Rules<MemberInput> = { personId: rules.personId, role: roleRule };
const UPDATE: Rules<MemberPatch> = {
  role: rules.optional(roleRule),
  active: rules.optional(rules.boolean),
};

@LabController('materiel')
export class MembersController {
  constructor(
    private readonly members: MembersService,
    private readonly directory: DirectoryClient,
  ) {}

  @Allow('manageMembers')
  @Get('members')
  list(
    @Query(new QueryPipe<{ page?: number | undefined }>({ page: pageRule }, ['page']))
    { page }: { page?: number | undefined },
  ): Promise<Page<MemberView>> {
    return this.members.list(page);
  }

  @Allow('manageMembers', 'member.create')
  @Post('members')
  create(
    @Me() me: CurrentLabMember,
    @Body(new BodyPipe(CREATE)) input: MemberInput,
  ): Promise<MemberView> {
    return this.members.create(me, input);
  }

  @Allow('manageMembers', 'member.update')
  @Patch('members/:personId')
  update(
    @Me() me: CurrentLabMember,
    @Param('personId', PersonIdPipe) personId: string,
    @Body(new BodyPipe(UPDATE)) patch: MemberPatch,
  ): Promise<MemberView> {
    if (patch.role === undefined && patch.active === undefined) {
      throw fieldError('role', 'Indiquez un rôle ou un statut.', 'REQUIRED');
    }
    return this.members.update(me, personId, patch);
  }

  /** Nom d'une personne du référentiel, pour vérifier un identifiant avant de l'ajouter. */
  @Allow('manageMembers')
  @Get('people/:personId')
  person(
    @Param('personId', PersonIdPipe) personId: string,
  ): Promise<{ person: PersonRef; status: Lookup }> {
    return this.directory.lookup(personId);
  }

  @Allow('manageEquipment')
  @Get('assignable-members')
  assignable(): Promise<PersonRef[]> {
    return this.members.assignable();
  }
}
