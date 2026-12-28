import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import { toActor } from '../common/current-actor.js';
import { BodyPipe, IdParamPipe } from '../common/validation.js';
import {
  CAMPAIGN_INPUT_RULES,
  CampaignIdPipe,
  DEFENSE_SLOT_INPUT_RULES,
  type CampaignInput,
  type CampaignRef,
  type CampaignView,
  type DefenseDayView,
  type DefenseSlotInput,
  type DefenseSlotView,
} from './campaigns.dto.js';
import { CampaignsService } from './campaigns.service.js';

/**
 * Campagne en cours et plages de soutenance (tag `campaigns` du contrat).
 * Les chemins fixes (`current`) sont déclarés avant les chemins à paramètre.
 */
@Controller('pfe/campaigns')
export class CampaignsController {
  constructor(@Inject(CampaignsService) private readonly campaigns: CampaignsService) {}

  /** getCurrentCampaign */
  @Roles('student', 'teacher', 'department-head', 'administration')
  @Get('current')
  getCurrent(): Promise<CampaignView> {
    return this.campaigns.getCurrent();
  }

  /** updateCurrentCampaign */
  @Roles('administration')
  @Put('current')
  updateCurrent(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new BodyPipe(CAMPAIGN_INPUT_RULES)) input: CampaignInput,
  ): Promise<CampaignView> {
    return this.campaigns.updateCurrent(toActor(user), input);
  }

  /** listDefenseSlots */
  @Roles('administration')
  @Get(':campaignId/defense-slots')
  listDefenseSlots(
    @Param('campaignId', new CampaignIdPipe()) campaignId: CampaignRef,
  ): Promise<{ data: DefenseDayView[] }> {
    return this.campaigns.listDefenseSlots(campaignId);
  }

  /** createDefenseSlot */
  @Roles('administration')
  @Post(':campaignId/defense-slots')
  createDefenseSlot(
    @CurrentUser() user: AuthenticatedUser,
    @Param('campaignId', new CampaignIdPipe()) campaignId: CampaignRef,
    @Body(new BodyPipe(DEFENSE_SLOT_INPUT_RULES)) input: DefenseSlotInput,
  ): Promise<DefenseSlotView> {
    return this.campaigns.createDefenseSlot(toActor(user), campaignId, input);
  }

  /** deleteDefenseSlot */
  @Roles('administration')
  @Delete(':campaignId/defense-slots/:slotId')
  @HttpCode(204)
  async deleteDefenseSlot(
    @CurrentUser() user: AuthenticatedUser,
    @Param('campaignId', new CampaignIdPipe()) campaignId: CampaignRef,
    @Param('slotId', new IdParamPipe('slotId')) slotId: number,
  ): Promise<void> {
    await this.campaigns.deleteDefenseSlot(toActor(user), campaignId, slotId);
  }
}
