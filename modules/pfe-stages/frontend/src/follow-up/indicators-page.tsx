'use client';

import { Fragment, useState, type ReactNode } from 'react';
import { Button, PageHeader } from '@estin/shell-ui';
import { APPLICATION_STATUS_LABELS } from '../applications/labels';
import type { ApplicationStatus } from '../applications/types';
import { STATUS_LABELS as DEFENSE_LABELS } from '../defenses/labels';
import type { DefenseStatus } from '../defenses/types';
import { DOCUMENTS, DOCUMENT_TYPES } from '../files/labels';
import { formatDateTime } from '../lib/format';
import { apiPath, pagePath } from '../lib/paths';
import { isAdmin } from '../lib/session';
import { useApi } from '../lib/use-api';
import { SPECIALTY_LABELS, STATUS_LABELS as SUBJECT_LABELS, optionsOf } from '../subjects/labels';
import type { SubjectStatus } from '../subjects/types';
import { Loaded } from '../ui/page-states';
import { Screen } from '../ui/screen';
import { Select } from '../ui/select';
import styles from '../ui/ui.module.css';
import { useNotice } from '../ui/use-notice';
import { FollowUpNav } from './follow-up-nav';
import { ReminderDialog, type ReminderTarget } from './reminder-dialog';
import type { Indicators } from './types';

interface Figure {
  label: string;
  value: ReactNode;
  /** Page du module où la scolarité agit sur ce chiffre. */
  to?: string;
}

function Figures({
  title,
  figures,
  children,
}: {
  title: string;
  figures: Figure[];
  children?: ReactNode;
}) {
  return (
    <section className={styles.section}>
      <h2>{title}</h2>
      <dl className={styles.details}>
        {figures.map(({ label, value, to }) => (
          <Fragment key={label}>
            <dt>{to ? <a href={pagePath(to)}>{label}</a> : label}</dt>
            <dd>{value}</dd>
          </Fragment>
        ))}
      </dl>
      {children}
    </section>
  );
}

/** Les statuts que la scolarité ne traite pas n'ont pas de lien. */
function subjectFigures({ subjects }: Indicators): Figure[] {
  const { byStatus } = subjects;
  const status = (key: SubjectStatus): Figure => ({
    label: SUBJECT_LABELS[key].label,
    value: byStatus[key],
  });
  return [
    {
      label: 'En attente de votre décision',
      value: byStatus.submitted + byStatus.in_review,
      to: '/sujets',
    },
    status('approved'),
    status('closed'),
    status('changes_requested'),
    status('rejected'),
    status('draft'),
    {
      label: 'Places prises',
      value: `${subjects.placesTaken} sur ${subjects.capacity}`,
      to: '/affectations',
    },
    { label: 'Sans candidature', value: subjects.withoutApplication, to: '/suivi/sujets' },
    { label: 'Sans affectation', value: subjects.withoutAssignment, to: '/suivi/sujets' },
  ];
}

const applicationFigures = ({ applications }: Indicators): Figure[] =>
  Object.entries(APPLICATION_STATUS_LABELS).map(([status, { label }]) => ({
    label,
    value: applications.byStatus[status as ApplicationStatus],
    to: status === 'pending' ? '/candidatures' : undefined,
  }));

const studentFigures = ({ students }: Indicators): Figure[] => [
  { label: 'Candidats', value: students.applicants, to: '/candidatures' },
  { label: 'Affectés', value: students.assigned, to: '/affectations' },
  { label: 'Candidats sans affectation', value: students.unassigned, to: '/affectations' },
];

const fileFigures = ({ files, defenses }: Indicators): Figure[] => [
  { label: 'Complets', value: files.complete, to: '/dossiers' },
  { label: 'Incomplets', value: files.incomplete, to: '/suivi/affectations' },
  ...DOCUMENT_TYPES.map((type) => ({
    label: `${DOCUMENTS[type].title} à déposer`,
    value: files.missing[type],
  })),
  { label: 'Complets à programmer', value: defenses.toSchedule, to: '/dossiers' },
];

const defenseFigures = ({ defenses }: Indicators): Figure[] => [
  ...Object.entries(DEFENSE_LABELS).map(([status, { label }]) => ({
    label,
    value: defenses.byStatus[status as DefenseStatus],
  })),
  { label: 'À venir', value: defenses.upcoming, to: '/soutenances' },
];

function Dashboard() {
  const [specialty, setSpecialty] = useState('');
  const indicators = useApi<Indicators>(
    apiPath(`/indicators${specialty && `?specialty=${specialty}`}`),
  );
  const [target, setTarget] = useState<ReminderTarget>();
  const { notice, announce } = useNotice();

  return (
    <>
      <PageHeader title="Suivi" description="L’avancement des PFE de l’année." />
      <FollowUpNav current="/suivi" />
      {notice}
      <div className={styles.filters}>
        <Select
          label="Spécialité"
          name="specialty"
          value={specialty}
          onChange={(event) => setSpecialty(event.target.value)}
          options={[{ value: '', label: 'Toutes les spécialités' }, ...optionsOf(SPECIALTY_LABELS)]}
        />
      </div>
      <Loaded resource={indicators}>
        {(data) => (
          <>
            <p className={styles.muted}>
              Année {data.academicYear}, chiffres du {formatDateTime(data.generatedAt)}.
            </p>
            <Figures title="Sujets" figures={subjectFigures(data)} />
            <Figures title="Candidatures" figures={applicationFigures(data)} />
            <Figures title="Étudiants" figures={studentFigures(data)} />
            <Figures title="Dossiers" figures={fileFigures(data)}>
              {(specialty !== '' || data.files.incomplete > 0) && (
                <Button onClick={() => setTarget('all')}>Relancer les dossiers incomplets</Button>
              )}
            </Figures>
            <Figures title="Soutenances" figures={defenseFigures(data)} />
          </>
        )}
      </Loaded>
      <ReminderDialog target={target} onClose={() => setTarget(undefined)} onDone={announce} />
    </>
  );
}

export function IndicatorsPage() {
  return (
    <Screen section="/suivi" allow={isAdmin}>
      {() => <Dashboard />}
    </Screen>
  );
}
