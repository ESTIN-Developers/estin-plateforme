'use client';

import { useState } from 'react';
import { DataTable, PageHeader, type DataTableColumn } from '@estin/shell-ui';
import { formatDateTime } from '../lib/format';
import { apiPath, pagePath } from '../lib/paths';
import { isAdmin, isTeacher, type Session } from '../lib/session';
import { useApi, type List } from '../lib/use-api';
import { useNames } from '../lib/use-names';
import { EmptyState } from '../ui/empty-state';
import { LinkButton } from '../ui/link-button';
import { Loaded } from '../ui/page-states';
import { Screen } from '../ui/screen';
import { Select } from '../ui/select';
import styles from '../ui/ui.module.css';
import { DefenseView } from './defense-view';
import { ROLE_LABELS, STATUS_LABELS, juryOf, roleIn } from './labels';
import { SlotSection } from './slots';
import { DefenseStatusBadge } from './status-badge';
import type { Defense } from './types';

function DefenseTable({
  session,
  defenses,
  emptyMessage,
}: {
  session: Session;
  defenses: Defense[];
  emptyMessage: string;
}) {
  const office = isAdmin(session);
  const name = useNames(
    session,
    defenses.flatMap((defense) => [
      defense.studentId,
      defense.slot.roomId,
      ...(office ? juryOf(defense).map((seat) => seat.teacherId) : []),
    ]),
  );
  const jury: DataTableColumn<Defense> = {
    key: 'examiners',
    header: 'Jury',
    render: (defense) =>
      juryOf(defense)
        .map((seat) => `${name(seat.teacherId)} (${ROLE_LABELS[seat.role].toLowerCase()})`)
        .join(', '),
  };
  const role: DataTableColumn<Defense> = {
    key: 'role',
    header: 'Votre rôle',
    render: (defense) => {
      const held = roleIn(defense, session.personId);
      return held ? ROLE_LABELS[held] : '';
    },
  };
  return (
    <DataTable
      caption="Soutenances de l’année"
      hideCaption
      rows={defenses}
      getRowKey={(defense) => defense.id}
      emptyMessage={emptyMessage}
      columns={[
        {
          key: 'startsAt',
          header: 'Date',
          render: (defense) => formatDateTime(defense.slot.startsAt),
        },
        { key: 'roomId', header: 'Salle', render: (defense) => name(defense.slot.roomId) },
        { key: 'studentId', header: 'Étudiant', render: (defense) => name(defense.studentId) },
        {
          key: 'subjectTitle',
          header: 'Sujet',
          render: (defense) => (
            <a href={pagePath(`/soutenances/${defense.id}`)}>{defense.subjectTitle}</a>
          ),
        },
        office ? jury : role,
        {
          key: 'status',
          header: 'État',
          render: (defense) => <DefenseStatusBadge status={defense.status} />,
        },
      ]}
    />
  );
}

const VIEWS = [
  { value: '', label: 'Toutes' },
  ...Object.entries(STATUS_LABELS).map(([value, { label }]) => ({ value, label })),
];

function OfficeList({ session, defenses }: { session: Session; defenses: Defense[] }) {
  const [status, setStatus] = useState('');
  const inStatus = (wanted: string) =>
    defenses.filter((defense) => !wanted || defense.status === wanted);
  return (
    <>
      <div className={styles.filters}>
        <Select
          label="Afficher"
          name="status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          options={VIEWS.map(({ value, label }) => ({
            value,
            label: `${label} (${inStatus(value).length})`,
          }))}
        />
      </div>
      <DefenseTable
        session={session}
        defenses={inStatus(status)}
        emptyMessage={
          status
            ? 'Aucune soutenance dans cet état.'
            : 'Aucune soutenance programmée cette année. Programmez-en depuis un dossier complet.'
        }
      />
    </>
  );
}

function StaffDefenses({ session }: { session: Session }) {
  const defenses = useApi<List<Defense>>(apiPath('/defenses'));
  const office = isAdmin(session);
  return (
    <>
      <PageHeader
        title="Soutenances"
        description={
          office
            ? 'Les soutenances de l’année et les plages où les programmer.'
            : 'Les soutenances de vos étudiants et celles où vous siégez.'
        }
        actions={
          office && (
            <LinkButton to="/soutenances/proposition" variant="secondary">
              Proposer un planning
            </LinkButton>
          )
        }
      />
      <div className={styles.section}>
        <Loaded resource={defenses}>
          {({ items }) =>
            office ? (
              <OfficeList session={session} defenses={items} />
            ) : (
              <DefenseTable
                session={session}
                defenses={items}
                emptyMessage="Aucune soutenance cette année : elles apparaissent ici une fois programmées."
              />
            )
          }
        </Loaded>
      </div>
      {office && <SlotSection session={session} />}
    </>
  );
}

function StudentDefense({ session }: { session: Session }) {
  const defenses = useApi<List<Defense>>(apiPath('/defenses'));
  return (
    <>
      <PageHeader title="Ma soutenance" />
      <Loaded resource={defenses}>
        {({ items: [defense] }) =>
          defense ? (
            <DefenseView session={session} defense={defense} reload={defenses.reload} />
          ) : (
            <>
              <EmptyState>
                Votre soutenance n’est pas encore programmée. La scolarité la programme quand votre
                dossier est complet.
              </EmptyState>
              <p>
                <a href={pagePath('/dossiers')}>Voir mon dossier</a>
              </p>
            </>
          )
        }
      </Loaded>
    </>
  );
}

export function DefenseListPage() {
  return (
    <Screen section="/soutenances">
      {(session) =>
        isAdmin(session) || isTeacher(session) ? (
          <StaffDefenses session={session} />
        ) : (
          <StudentDefense session={session} />
        )
      }
    </Screen>
  );
}
