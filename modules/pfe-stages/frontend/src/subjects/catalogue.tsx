'use client';

import { useState } from 'react';
import { DataTable, PageHeader, TextField } from '@estin/shell-ui';
import { countOf } from '../lib/format';
import { apiPath } from '../lib/paths';
import type { Session } from '../lib/session';
import { useApi, type List } from '../lib/use-api';
import { useNames } from '../lib/use-names';
import { Loaded } from '../ui/page-states';
import { Select } from '../ui/select';
import styles from '../ui/ui.module.css';
import {
  capacityColumn,
  specialtiesColumn,
  statusColumn,
  supervisorColumn,
  titleColumn,
} from './columns';
import { DOMAIN_LABELS, optionsOf } from './labels';
import type { Subject } from './types';

const NO_FILTER = { search: '', domain: '', technology: '', supervisorId: '' };

/** Sans accents ni casse : « securite » trouve « Sécurité ». */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function filterSubjects(subjects: Subject[], filters: typeof NO_FILTER): Subject[] {
  const search = plain(filters.search.trim());
  const technology = plain(filters.technology);
  return subjects.filter(
    (subject) =>
      (!search || plain(`${subject.title} ${subject.description}`).includes(search)) &&
      (!filters.domain || subject.domain === filters.domain) &&
      (!technology || subject.technologies.some((name) => plain(name) === technology)) &&
      (!filters.supervisorId || subject.supervisorId === filters.supervisorId),
  );
}

function Results({ session, subjects }: { session: Session; subjects: Subject[] }) {
  const [filters, setFilters] = useState(NO_FILTER);
  const name = useNames(
    session,
    subjects.map((subject) => subject.supervisorId),
  );
  const change =
    (field: keyof typeof NO_FILTER) =>
    ({ target }: { target: { value: string } }) =>
      setFilters((current) => ({ ...current, [field]: target.value }));

  const technologies = new Map(
    subjects.flatMap((subject) => subject.technologies).map((value) => [plain(value), value]),
  );
  const supervisors = [...new Set(subjects.map((subject) => subject.supervisorId))]
    .map((id) => ({ value: id, label: name(id) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  const found = filterSubjects(subjects, filters);

  return (
    <>
      <form
        role="search"
        aria-label="Filtrer les sujets"
        className={styles.filters}
        onSubmit={(event) => event.preventDefault()}
      >
        <TextField
          label="Rechercher"
          name="search"
          type="search"
          value={filters.search}
          onChange={change('search')}
        />
        <Select
          label="Domaine"
          name="domain"
          value={filters.domain}
          onChange={change('domain')}
          options={[{ value: '', label: 'Tous les domaines' }, ...optionsOf(DOMAIN_LABELS)]}
        />
        <Select
          label="Technologie"
          name="technology"
          value={filters.technology}
          onChange={change('technology')}
          options={[
            { value: '', label: 'Toutes les technologies' },
            ...[...technologies.values()]
              .sort((a, b) => a.localeCompare(b, 'fr'))
              .map((value) => ({ value, label: value })),
          ]}
        />
        <Select
          label="Encadrant"
          name="supervisorId"
          value={filters.supervisorId}
          onChange={change('supervisorId')}
          options={[{ value: '', label: 'Tous les encadrants' }, ...supervisors]}
        />
      </form>
      <p role="status" className={styles.muted}>
        {countOf(found.length, 'sujet')}
      </p>
      <DataTable
        caption="Sujets proposés"
        hideCaption
        rows={found}
        getRowKey={(subject) => subject.id}
        emptyMessage={
          subjects.length === 0
            ? 'Aucun sujet validé pour le moment. Revenez après la validation par la scolarité.'
            : 'Aucun sujet ne correspond. Modifiez la recherche ou les filtres.'
        }
        columns={[
          titleColumn,
          supervisorColumn(name),
          specialtiesColumn,
          capacityColumn,
          statusColumn,
        ]}
      />
    </>
  );
}

/** Catalogue de l'étudiant : l'API ne renvoie que les sujets ouverts à sa spécialité. */
export function Catalogue({ session }: { session: Session }) {
  const subjects = useApi<List<Subject>>(apiPath('/subjects'));
  return (
    <>
      <PageHeader
        title="Sujets de PFE"
        description="Les sujets validés cette année et ouverts à votre spécialité."
      />
      <Loaded resource={subjects}>
        {({ items }) => <Results session={session} subjects={items} />}
      </Loaded>
    </>
  );
}
