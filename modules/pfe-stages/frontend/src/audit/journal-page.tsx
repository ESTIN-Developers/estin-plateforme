'use client';

import { useState } from 'react';
import { Button, PageHeader, TextField } from '@estin/shell-ui';
import { useActiveTeachers } from '../lib/directory';
import { formatDateTime, toInstant } from '../lib/format';
import { apiPath, pagePath } from '../lib/paths';
import { isAdmin, type Session } from '../lib/session';
import { useApi } from '../lib/use-api';
import { personName, useNames } from '../lib/use-names';
import { optionsOf } from '../subjects/labels';
import { EmptyState } from '../ui/empty-state';
import { Loaded } from '../ui/page-states';
import { Screen } from '../ui/screen';
import { Select } from '../ui/select';
import styles from '../ui/ui.module.css';
import { ACTION_LABELS, ENTITY_LABELS, actorName, describeEvent, namedIds } from './sentences';
import type { AuditEvent, AuditPage } from './types';

const NO_FILTERS = { entityType: '', action: '', actorId: '', from: '', to: '' };
type Filters = typeof NO_FILTERS;

const startOfDay = (day: string) => toInstant(day, '00:00');

/** `to` est exclu par l'API : le début du lendemain garde le dernier jour choisi. */
function startOfNextDay(day: string) {
  const next = new Date(`${day}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return startOfDay(next.toISOString().slice(0, 10));
}

function queryOf({ from, to, ...exact }: Filters, cursor: string) {
  const params = new URLSearchParams(
    Object.entries({
      ...exact,
      from: from && startOfDay(from),
      to: to && startOfNextDay(to),
      cursor,
    }).filter(([, value]) => value !== ''),
  );
  return params.size > 0 ? `?${params}` : '';
}

function Entries({ events, name }: { events: AuditEvent[]; name: (id: string) => string }) {
  return (
    <ul className={styles.list}>
      {events.map((event) => {
        const { text, lines, path } = describeEvent(event, name);
        return (
          <li key={event.id}>
            {path ? <a href={pagePath(path)}>{text}</a> : text}
            {lines.map((line) => (
              <p key={line} className={styles.text}>
                {line}
              </p>
            ))}
            <p className={styles.muted}>
              <time dateTime={event.createdAt}>{formatDateTime(event.createdAt)}</time>
            </p>
          </li>
        );
      })}
    </ul>
  );
}

function Journal({ session }: { session: Session }) {
  const [filters, setFilters] = useState(NO_FILTERS);
  const [cursor, setCursor] = useState('');
  const page = useApi<AuditPage>(apiPath(`/audit-events${queryOf(filters, cursor)}`));
  const teachers = useActiveTeachers().data ?? [];
  const events = page.data?.items ?? [];
  const name = useNames(session, [filters.actorId, ...events.flatMap(namedIds)]);

  // Les enseignants, et toute personne qui figure sur la page affichée.
  const people = new Map(teachers.map((teacher) => [teacher.id, personName(teacher)]));
  for (const id of [filters.actorId, ...events.map((event) => event.actorId)]) {
    if (id && !people.has(id)) people.set(id, actorName(id, name));
  }
  const actors = [...people]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'fr'));

  const change = (key: keyof Filters, value: string) => {
    setFilters({ ...filters, [key]: value });
    setCursor('');
  };
  const filtered = Object.values(filters).some(Boolean);

  return (
    <>
      <PageHeader
        title="Journal"
        description="Les décisions, affectations et dépôts, du plus récent au plus ancien."
      />
      <div className={styles.filters}>
        <Select
          label="Élément"
          name="entityType"
          value={filters.entityType}
          onChange={(event) => change('entityType', event.target.value)}
          options={[{ value: '', label: 'Tous les éléments' }, ...optionsOf(ENTITY_LABELS)]}
        />
        <Select
          label="Action"
          name="action"
          value={filters.action}
          onChange={(event) => change('action', event.target.value)}
          options={[{ value: '', label: 'Toutes les actions' }, ...optionsOf(ACTION_LABELS)]}
        />
        <Select
          label="Personne"
          name="actorId"
          value={filters.actorId}
          onChange={(event) => change('actorId', event.target.value)}
          options={[{ value: '', label: 'Toutes les personnes' }, ...actors]}
        />
        <TextField
          label="Du"
          name="from"
          type="date"
          value={filters.from}
          onChange={(event) => change('from', event.target.value)}
        />
        <TextField
          label="Au"
          name="to"
          type="date"
          min={filters.from || undefined}
          value={filters.to}
          onChange={(event) => change('to', event.target.value)}
        />
      </div>
      <Loaded resource={page}>
        {({ items, nextCursor }) => (
          <>
            {items.length === 0 ? (
              <EmptyState>
                {filtered ? 'Aucune entrée ne correspond à ces filtres.' : 'Le journal est vide.'}
              </EmptyState>
            ) : (
              <div className={styles.section}>
                <Entries events={items} name={name} />
              </div>
            )}
            <div className={styles.actions}>
              {nextCursor && (
                <Button variant="secondary" onClick={() => setCursor(nextCursor)}>
                  Page suivante
                </Button>
              )}
              {cursor && (
                <Button variant="ghost" onClick={() => setCursor('')}>
                  Revenir aux plus récentes
                </Button>
              )}
            </div>
          </>
        )}
      </Loaded>
    </>
  );
}

export function JournalPage() {
  return (
    <Screen section="/journal" allow={isAdmin}>
      {(session) => <Journal session={session} />}
    </Screen>
  );
}
