import { Get, Query } from '@nestjs/common';
import { today } from '../common/dates.js';
import { pageRule, type Page } from '../common/pagination.js';
import { QueryPipe, fieldError, rules, type Rules } from '../common/validation.js';
import { Allow, LabController } from '../lab/decorators.js';
import { JOURNAL_ACTIONS } from './journal-actions.js';
import { JournalService, type JournalEntryView, type JournalQuery } from './journal.service.js';

/** Exportée : no-useless-assignment ne voit pas son usage dans un décorateur. */
export const JOURNAL_QUERY: Rules<JournalQuery> = {
  actorId: rules.optional(rules.personId),
  action: rules.optional(rules.oneOf(JOURNAL_ACTIONS)),
  outcome: rules.optional(rules.oneOf(['success', 'refused'])),
  from: rules.optional(rules.day),
  to: rules.optional(rules.day),
  page: pageRule,
};

@LabController('materiel/journal-entries')
export class JournalController {
  constructor(private readonly journal: JournalService) {}

  @Allow('viewJournal')
  @Get()
  list(
    @Query(new QueryPipe(JOURNAL_QUERY, ['page'])) query: JournalQuery,
  ): Promise<Page<JournalEntryView>> {
    if (query.from && (query.to ?? today()) < query.from) {
      throw fieldError('query.to', 'La date de fin doit suivre la date de début.', 'MINIMUM');
    }
    return this.journal.list(query);
  }
}
