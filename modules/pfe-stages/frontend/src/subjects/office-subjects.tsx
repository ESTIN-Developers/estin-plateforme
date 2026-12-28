'use client';

import { useState } from 'react';
import { DataTable, PageHeader } from '@estin/shell-ui';
import { formatDate } from '../lib/format';
import { apiPath } from '../lib/paths';
import type { Session } from '../lib/session';
import { useApi, type List } from '../lib/use-api';
import { useNames } from '../lib/use-names';
import { Loaded } from '../ui/page-states';
import { Select } from '../ui/select';
import styles from '../ui/ui.module.css';
import { specialtiesColumn, statusColumn, supervisorColumn, titleColumn } from './columns';
import { SPECIALTY_LABELS, optionsOf } from './labels';
import type { Specialty, Subject, SubjectStatus } from './types';

/** Les brouillons sont le travail en cours des enseignants : la scolarité ne les traite pas. */
const VIEWS: Record<string, { label: string; statuses: SubjectStatus[] }> = {
  pending: { label: 'À traiter', statuses: ['submitted', 'in_review'] },
  approved: { label: 'Validés', statuses: ['approved', 'closed'] },
  returned: { label: 'Renvoyés', statuses: ['changes_requested'] },
  rejected: { label: 'Refusés', statuses: ['rejected'] },
  all: {
    label: 'Tous',
    statuses: ['submitted', 'in_review', 'approved', 'closed', 'changes_requested', 'rejected'],
  },
};

function Queue({ session, subjects }: { session: Session; subjects: Subject[] }) {
  const [view, setView] = useState('pending');
  const [specialty, setSpecialty] = useState('');
  const ofSpecialty = subjects.filter(
    (subject) => !specialty || subject.specialties.includes(specialty as Specialty),
  );
  const inView = (key: string) =>
    ofSpecialty.filter((subject) => VIEWS[key]?.statuses.includes(subject.status));
  const rows = inView(view);
  // La file se traite dans l'ordre d'arrivée.
  if (view === 'pending') {
    rows.sort((a, b) => (a.submittedAt ?? '').localeCompare(b.submittedAt ?? ''));
  }
  const name = useNames(
    session,
    rows.map((subject) => subject.supervisorId),
  );

  return (
    <>
      <div className={styles.filters}>
        <Select
          label="Afficher"
          name="view"
          value={view}
          onChange={(event) => setView(event.target.value)}
          options={Object.entries(VIEWS).map(([value, { label }]) => ({
            value,
            label: `${label} (${inView(value).length})`,
          }))}
        />
        <Select
          label="Spécialité"
          name="specialty"
          value={specialty}
          onChange={(event) => setSpecialty(event.target.value)}
          options={[{ value: '', label: 'Toutes les spécialités' }, ...optionsOf(SPECIALTY_LABELS)]}
        />
      </div>
      <DataTable
        caption={`Sujets : ${VIEWS[view]?.label}`}
        hideCaption
        rows={rows}
        getRowKey={(subject) => subject.id}
        emptyMessage={
          view === 'pending'
            ? 'Rien à traiter : tous les sujets soumis ont été examinés.'
            : 'Aucun sujet dans cette catégorie cette année.'
        }
        columns={[
          titleColumn,
          supervisorColumn(name),
          specialtiesColumn,
          statusColumn,
          {
            key: 'submittedAt',
            header: 'Soumis le',
            render: (subject) => (subject.submittedAt ? formatDate(subject.submittedAt) : ''),
          },
        ]}
      />
    </>
  );
}

export function OfficeSubjects({ session }: { session: Session }) {
  const subjects = useApi<List<Subject>>(apiPath('/subjects'));
  return (
    <>
      <PageHeader
        title="Sujets de PFE"
        description="Examinez les sujets soumis par les enseignants et décidez de leur publication."
      />
      <Loaded resource={subjects}>
        {({ items }) => <Queue session={session} subjects={items} />}
      </Loaded>
    </>
  );
}
