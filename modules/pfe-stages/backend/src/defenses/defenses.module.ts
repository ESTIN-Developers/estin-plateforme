import { Module } from '@nestjs/common';
import { DefensesController } from './defenses.controller.js';
import { DefensesService } from './defenses.service.js';
import { ProposalService } from './proposal.service.js';
import { SchedulingService } from './scheduling.service.js';
import { SlotsController } from './slots.controller.js';
import { SlotsService } from './slots.service.js';

@Module({
  controllers: [SlotsController, DefensesController],
  providers: [SlotsService, DefensesService, SchedulingService, ProposalService],
})
export class DefensesModule {}
