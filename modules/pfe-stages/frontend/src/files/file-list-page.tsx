'use client';

import { useState } from 'react';
import { DataTable, PageHeader, type DataTableColumn } from '@estin/shell-ui';
import { apiPath, pagePath } from '../lib/paths';
import { isAdmin, isTeacher, type Session } from '../lib/session';
import { useApi, type List } from '../lib/use-api';
import { useNames } from '../lib/use-names';
import { EmptyState } from '../ui/empty-state';
import { Loaded } from '../ui/page-states';
import { Screen } from '../ui/screen';
import { Select } from '../ui/select';
import styles from '../ui/ui.module.css';
import { FileStatus } from './file-status';
import { FileView } from './file-view';
import type { PfeFile } from './types';

function StudentFile({ session }: { session: Session }) {
  const files = useApi<List<PfeFile>>(apiPath('/files'));
  return (
    <>
      <PageHeader title="Mon dossier" />
      <Loaded resource={files}>
        {({ items: [file] }) =>
          file ? (
            <FileView session={session} file={file} reload={files.reload} />
          ) : (
            <>
              <EmptyState>
                Vous n’avez pas encore de dossier : il est créé quand un encadrant accepte votre
                candidature.
              </EmptyState>
              <p>
                <a href={pagePath('/candidatures')}>Voir mes candidatures</a>
              </p>
            </>
          )
        }
      </Loaded>
    </>
  );
}

function scheduling(file: PfeFile, student: string) {
  if (file.defenseId) {
    return (
      <a
        href={pagePath(`/soutenances/${file.defenseId}`)}
        aria-label={`Voir la soutenance de ${student}`}
      >
        Voir
      </a>
    );
  }
  if (file.status === 'incomplete') return 'Dossier incomplet';
  return (
    <a
      href={pagePath(`/soutenances/programmer/${file.id}`)}
      aria-label={`Programmer la soutenance de ${student}`}
    >
      Programmer
    </a>
  );
}

function FileTable({
  session,
  files,
  caption,
  emptyMessage,
}: {
  session: Session;
  files: PfeFile[];
  caption: string;
  emptyMessage: string;
}) {
  const name = useNames(
    session,
    files.flatMap((file) => [file.studentId, file.supervisorId]),
  );
  const office: DataTableColumn<PfeFile>[] = [
    { key: 'supervisorId', header: 'Encadrant', render: (file) => name(file.supervisorId) },
    {
      key: 'defenseId',
      header: 'Soutenance',
      render: (file) => scheduling(file, name(file.studentId)),
    },
  ];
  return (
    <DataTable
      caption={caption}
      hideCaption
      rows={files}
      getRowKey={(file) => file.id}
      emptyMessage={emptyMessage}
      columns={[
        {
          key: 'studentId',
          header: 'Étudiant',
          render: (file) => <a href={pagePath(`/dossiers/${file.id}`)}>{name(file.studentId)}</a>,
        },
        { key: 'subjectTitle', header: 'Sujet' },
        { key: 'status', header: 'Pièces', render: (file) => <FileStatus file={file} /> },
        ...(isAdmin(session) ? office : []),
      ]}
    />
  );
}

const VIEWS = [
  { value: '', label: 'Tous' },
  { value: 'incomplete', label: 'Incomplets' },
  { value: 'complete', label: 'Complets' },
];

function OfficeFiles({ session, files }: { session: Session; files: PfeFile[] }) {
  const [view, setView] = useState('');
  const inView = (status: string) => files.filter((file) => !status || file.status === status);
  return (
    <>
      <div className={styles.filters}>
        <Select
          label="Afficher"
          name="view"
          value={view}
          onChange={(event) => setView(event.target.value)}
          options={VIEWS.map(({ value, label }) => ({
            value,
            label: `${label} (${inView(value).length})`,
          }))}
        />
      </div>
      <FileTable
        session={session}
        files={inView(view)}
        caption="Dossiers de l’année"
        emptyMessage={
          view
            ? 'Aucun dossier dans cette catégorie.'
            : 'Aucun dossier cette année : ils apparaissent quand des étudiants sont affectés.'
        }
      />
    </>
  );
}

function StaffFiles({ session }: { session: Session }) {
  const files = useApi<List<PfeFile>>(apiPath('/files'));
  const office = isAdmin(session);
  return (
    <>
      <PageHeader
        title="Dossiers de PFE"
        description={
          office
            ? 'Les dossiers de l’année et les pièces qui manquent.'
            : 'Les dossiers de vos étudiants. L’autorisation de soutenance vous revient.'
        }
      />
      <Loaded resource={files}>
        {({ items }) =>
          office ? (
            <OfficeFiles session={session} files={items} />
          ) : (
            <FileTable
              session={session}
              files={items}
              caption="Dossiers de mes étudiants"
              emptyMessage="Aucun dossier cette année : il apparaît quand vous acceptez la candidature d’un étudiant."
            />
          )
        }
      </Loaded>
    </>
  );
}

export function FileListPage() {
  return (
    <Screen section="/dossiers">
      {(session) =>
        isAdmin(session) || isTeacher(session) ? (
          <StaffFiles session={session} />
        ) : (
          <StudentFile session={session} />
        )
      }
    </Screen>
  );
}
