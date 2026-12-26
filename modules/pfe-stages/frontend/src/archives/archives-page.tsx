'use client';

import { useState } from 'react';
import { Button, DataTable, PageHeader, TextField } from '@estin/shell-ui';
import { DOCUMENTS } from '../files/labels';
import { academicYearOf, countOf, formatDate } from '../lib/format';
import { apiPath, pagePath } from '../lib/paths';
import { isAdmin, type Session } from '../lib/session';
import { useApi, type List } from '../lib/use-api';
import { useNames } from '../lib/use-names';
import { Loaded } from '../ui/page-states';
import { Screen } from '../ui/screen';
import { Select } from '../ui/select';
import styles from '../ui/ui.module.css';
import type { Archive } from './types';

/** Années proposées : l'année en cours et les cinq précédentes. */
function recentYears() {
  const current = Number(academicYearOf(new Date().toISOString()).slice(0, 4));
  return Array.from({ length: 6 }, (_, back) => `${current - back}-${current - back + 1}`);
}

/** Liens de téléchargement directs, comme ceux de `ui/pdf-versions`. */
function Pieces({ archive, student }: { archive: Archive; student: string }) {
  const pieces = [
    ...archive.documents.map((document) => ({
      label: DOCUMENTS[document.type].title,
      href: apiPath(`/files/${archive.assignmentId}/versions/${document.id}/content`),
    })),
    ...(archive.report
      ? [
          {
            label: 'Rapport de soutenance',
            href: apiPath(`/defenses/${archive.id}/reports/${archive.report.id}/content`),
          },
        ]
      : []),
  ];
  return (
    <>
      {pieces.map(({ label, href }) => (
        <p key={label} className={styles.text}>
          <a href={href} aria-label={`${label} de ${student}`}>
            {label}
          </a>
        </p>
      ))}
    </>
  );
}

function ArchiveTable({
  session,
  archives,
  emptyMessage,
}: {
  session: Session;
  archives: Archive[];
  emptyMessage: string;
}) {
  const name = useNames(
    session,
    archives.flatMap((a) => [a.studentId, a.supervisorId, a.slot.roomId]),
  );
  return (
    <>
      <p role="status" className={styles.count}>
        {countOf(archives.length, 'dossier archivé', 'dossiers archivés')}
      </p>
      <DataTable
        caption="Dossiers archivés"
        hideCaption
        rows={archives}
        getRowKey={(archive) => archive.id}
        emptyMessage={emptyMessage}
        columns={[
          { key: 'studentId', header: 'Étudiant', render: (a) => name(a.studentId) },
          {
            key: 'subjectTitle',
            header: 'Sujet',
            render: (a) => <a href={pagePath(`/soutenances/${a.id}`)}>{a.subjectTitle}</a>,
          },
          { key: 'supervisorId', header: 'Encadrant', render: (a) => name(a.supervisorId) },
          {
            key: 'slot',
            header: 'Soutenance',
            render: (a) => `${formatDate(a.slot.startsAt)}, ${name(a.slot.roomId)}`,
          },
          {
            key: 'archivedAt',
            header: 'Archivée le',
            render: (a) => (a.archivedAt ? formatDate(a.archivedAt) : ''),
          },
          {
            key: 'documents',
            header: 'Pièces',
            render: (a) => <Pieces archive={a} student={name(a.studentId)} />,
          },
          {
            key: 'content',
            header: 'Dossier entier',
            render: (a) => (
              <a
                href={apiPath(`/archives/${a.id}/content`)}
                aria-label={`Télécharger le dossier de ${name(a.studentId)} (ZIP)`}
              >
                Télécharger (ZIP)
              </a>
            ),
          },
        ]}
      />
    </>
  );
}

function Archives({ session }: { session: Session }) {
  const [years] = useState(recentYears);
  const [academicYear, setAcademicYear] = useState(years[0] ?? '');
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const query = new URLSearchParams({ academicYear, ...(q ? { q } : {}) });
  const archives = useApi<List<Archive>>(apiPath(`/archives?${query}`));

  return (
    <>
      <PageHeader
        title="Archives"
        description="Les dossiers de PFE archivés, avec leurs pièces et le rapport de soutenance."
      />
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          setQ(typed.trim());
        }}
      >
        <div className={styles.filters}>
          <Select
            label="Année universitaire"
            name="academicYear"
            value={academicYear}
            onChange={(event) => setAcademicYear(event.target.value)}
            options={years.map((year) => ({ value: year, label: year }))}
          />
          <TextField
            label="Étudiant, encadrant ou sujet"
            name="q"
            type="search"
            maxLength={100}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>
        <div className={styles.actions}>
          <Button type="submit">Rechercher</Button>
        </div>
      </form>
      <Loaded resource={archives}>
        {({ items }) => (
          <ArchiveTable
            session={session}
            archives={items}
            emptyMessage={
              q
                ? 'Aucun dossier archivé ne correspond à cette recherche.'
                : 'Aucun dossier archivé pour cette année : un dossier arrive ici quand sa soutenance est archivée.'
            }
          />
        )}
      </Loaded>
    </>
  );
}

export function ArchivesPage() {
  return (
    <Screen section="/archives" allow={isAdmin}>
      {(session) => <Archives session={session} />}
    </Screen>
  );
}
