'use client';

import { useState } from 'react';
import { DataTable, PageHeader } from '@estin/shell-ui';
import { countOf } from '../lib/format';
import { apiPath, pagePath } from '../lib/paths';
import { isAdmin, type Session } from '../lib/session';
import { useApi, type List } from '../lib/use-api';
import { useNames } from '../lib/use-names';
import { DOMAIN_LABELS, SPECIALTY_LABELS, optionsOf, specialtiesText } from '../subjects/labels';
import { SubjectStatusBadge } from '../subjects/status-badge';
import type { Specialty } from '../subjects/types';
import { Loaded } from '../ui/page-states';
import { Screen } from '../ui/screen';
import { Select } from '../ui/select';
import styles from '../ui/ui.module.css';
import { FollowUpNav } from './follow-up-nav';
import type { WatchedSubject } from './types';

const PROBLEMS: Record<string, { label: string; has: (subject: WatchedSubject) => boolean }> = {
  '': { label: 'Tous', has: () => true },
  no_application: { label: 'Sans candidature', has: (subject) => subject.applications === 0 },
  no_assignment: { label: 'Sans affectation', has: (subject) => subject.assigned === 0 },
};

const applicationsText = ({ applications, pendingApplications }: WatchedSubject) =>
  pendingApplications > 0
    ? `${applications}, dont ${pendingApplications} en attente`
    : applications;

function WatchList({ session, subjects }: { session: Session; subjects: WatchedSubject[] }) {
  const [problem, setProblem] = useState('');
  const [specialty, setSpecialty] = useState('');
  const ofSpecialty = subjects.filter(
    (subject) => !specialty || subject.specialties.includes(specialty as Specialty),
  );
  const having = (key: string) =>
    ofSpecialty.filter((subject) => PROBLEMS[key]?.has(subject) ?? true);
  const rows = having(problem);
  const name = useNames(
    session,
    rows.map((subject) => subject.supervisorId),
  );

  return (
    <>
      <div className={styles.filters}>
        <Select
          label="Afficher"
          name="problem"
          value={problem}
          onChange={(event) => setProblem(event.target.value)}
          options={Object.entries(PROBLEMS).map(([value, { label }]) => ({
            value,
            label: `${label} (${having(value).length})`,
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
      <p role="status" className={styles.muted}>
        {countOf(rows.length, 'sujet')}
      </p>
      <DataTable
        caption="Sujets à surveiller"
        hideCaption
        rows={rows}
        getRowKey={(subject) => subject.subjectId}
        emptyMessage={
          subjects.length === 0
            ? 'Aucun sujet validé cette année.'
            : 'Aucun sujet ne correspond à ces filtres.'
        }
        columns={[
          {
            key: 'title',
            header: 'Sujet',
            render: (s) => <a href={pagePath(`/sujets/${s.subjectId}`)}>{s.title}</a>,
          },
          { key: 'supervisorId', header: 'Encadrant', render: (s) => name(s.supervisorId) },
          {
            key: 'domain',
            header: 'Domaine',
            render: (s) => (s.domain ? DOMAIN_LABELS[s.domain] : ''),
          },
          {
            key: 'specialties',
            header: 'Spécialités',
            render: (s) => specialtiesText(s.specialties),
          },
          {
            key: 'status',
            header: 'État',
            render: (s) => <SubjectStatusBadge status={s.status} />,
          },
          { key: 'applications', header: 'Candidatures', render: applicationsText },
          {
            key: 'assigned',
            header: 'Affectés',
            render: (s) => `${s.assigned} sur ${s.capacity}`,
          },
        ]}
      />
    </>
  );
}

function SubjectWatch({ session }: { session: Session }) {
  const subjects = useApi<List<WatchedSubject>>(apiPath('/subject-watch'));
  return (
    <>
      <PageHeader
        title="Sujets à surveiller"
        description="Les sujets validés ou complets de l’année, les moins demandés d’abord."
      />
      <FollowUpNav current="/suivi/sujets" />
      <Loaded resource={subjects}>
        {({ items }) => <WatchList session={session} subjects={items} />}
      </Loaded>
    </>
  );
}

export function SubjectWatchPage() {
  return (
    <Screen section="/suivi" allow={isAdmin}>
      {(session) => <SubjectWatch session={session} />}
    </Screen>
  );
}
