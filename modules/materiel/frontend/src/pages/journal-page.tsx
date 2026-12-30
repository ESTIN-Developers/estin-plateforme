'use client';

import { useCallback, useState } from 'react';
import { PageHeader, TextField } from '@estin/shell-ui';
import { get } from '../api';
import { optionsOf } from '../components/badges';
import { Filters } from '../components/filters';
import { NONE, formatInstant, personLabel } from '../format';
import { useDebounced, useLoaded } from '../hooks';
import { m } from '../i18n';
import type { JournalEntry, Page } from '../types';
import { Await, Badge, Pagination, ResponsiveTable, Select } from '../ui';

const NO_FILTER = { actorId: '', action: '', outcome: '', from: '', to: '' };
const ACTIONS: Record<string, string> = m.journal.actions;
const PERSON = /^(etu|ens|adm|tst)-\d{4}$/;

/** E4 : journal en lecture seule, filtré par utilisateur, action et période (US03). */
export function JournalPage() {
  const [filters, setFilters] = useState(NO_FILTER);
  const [page, setPage] = useState(1);
  const typed = useDebounced(filters.actorId.trim().toLowerCase());
  // Identifiant en cours de frappe : pas encore un filtre.
  const actorId = PERSON.test(typed) ? typed : '';
  const { action, outcome, from, to } = filters;
  const { state, reload } = useLoaded(
    useCallback(
      () =>
        get<Page<JournalEntry>>('/journal-entries', { actorId, action, outcome, from, to, page }),
      [actorId, action, outcome, from, to, page],
    ),
  );
  const set = (change: Partial<typeof NO_FILTER>) => {
    setFilters({ ...filters, ...change });
    setPage(1);
  };
  return (
    <>
      <PageHeader title={m.journal.title} description={m.journal.description} />
      <Filters onReset={() => set(NO_FILTER)}>
        <TextField
          label={m.journal.user}
          name="actorId"
          placeholder="ens-0010"
          autoComplete="off"
          value={filters.actorId}
          onChange={(event) => set({ actorId: event.target.value })}
        />
        <Select
          label={m.journal.action}
          name="action"
          placeholder={m.common.allFeminine}
          options={optionsOf(m.journal.actions)}
          value={action}
          onChange={(event) => set({ action: event.target.value })}
        />
        <Select
          label={m.journal.outcome}
          name="outcome"
          placeholder={m.common.all}
          options={[
            { value: 'success', label: m.journal.success },
            { value: 'refused', label: m.journal.refused },
          ]}
          value={outcome}
          onChange={(event) => set({ outcome: event.target.value })}
        />
        <TextField
          label={m.journal.from}
          name="from"
          type="date"
          value={from}
          onChange={(event) => set({ from: event.target.value })}
        />
        <TextField
          label={m.journal.to}
          name="to"
          type="date"
          value={to}
          onChange={(event) => set({ to: event.target.value })}
        />
      </Filters>
      <Await of={state} reload={reload}>
        {(entries) => (
          <>
            <ResponsiveTable
              caption={m.journal.title}
              rows={entries.data}
              rowKey={(row) => row.id}
              empty={m.journal.empty}
              columns={[
                {
                  key: 'date',
                  header: m.common.date,
                  render: (row) => formatInstant(row.createdAt),
                },
                {
                  key: 'actor',
                  header: m.journal.user,
                  render: (row) =>
                    row.actor.name ? `${row.actor.name} (${row.actor.id})` : personLabel(row.actor),
                },
                {
                  key: 'action',
                  header: m.journal.action,
                  card: 'title',
                  render: (row) => ACTIONS[row.action] ?? row.action,
                },
                { key: 'object', header: m.journal.object, render: (row) => row.object ?? NONE },
                {
                  key: 'outcome',
                  header: m.journal.outcome,
                  render: (row) => (
                    <Badge tone={row.outcome === 'success' ? 'success' : 'danger'}>
                      {row.outcome === 'success' ? m.journal.success : m.journal.refused}
                    </Badge>
                  ),
                },
              ]}
            />
            <Pagination page={entries.pagination} onChange={setPage} />
          </>
        )}
      </Await>
    </>
  );
}
