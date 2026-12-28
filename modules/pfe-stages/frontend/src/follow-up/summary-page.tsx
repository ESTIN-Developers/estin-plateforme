'use client';

import { useState } from 'react';
import { Alert, Button, DataTable, PageHeader } from '@estin/shell-ui';
import { FileStatus } from '../files/file-status';
import { academicYearOf, countOf, formatDate, formatDateTime } from '../lib/format';
import { apiPath, pagePath } from '../lib/paths';
import { isAdmin, type Session } from '../lib/session';
import { useApi, type List } from '../lib/use-api';
import { loadNames, useNames } from '../lib/use-names';
import { useSubmit } from '../lib/use-submit';
import { DOMAIN_LABELS, SPECIALTY_LABELS, optionsOf } from '../subjects/labels';
import { Loaded } from '../ui/page-states';
import { Screen } from '../ui/screen';
import { Select } from '../ui/select';
import styles from '../ui/ui.module.css';
import { useNotice } from '../ui/use-notice';
import { downloadCsv } from './csv';
import { FollowUpNav } from './follow-up-nav';
import { ReminderDialog, type ReminderTarget } from './reminder-dialog';
import { namedIds, summaryCsv } from './summary-csv';
import type { SummaryRow } from './types';

const NO_FILTERS = {
  supervisorId: '',
  domain: '',
  specialty: '',
  fileStatus: '',
  scheduled: '',
};
type Filters = typeof NO_FILTERS;

const valuesOf = ({
  supervisorId,
  domain,
  specialty,
  fileStatus,
  defense,
}: SummaryRow): Filters => ({
  supervisorId,
  domain: domain ?? '',
  specialty: specialty ?? '',
  fileStatus,
  scheduled: defense ? 'yes' : 'no',
});

const matches = (row: SummaryRow, filters: Filters) => {
  const values = valuesOf(row);
  return Object.entries(filters).every(
    ([key, wanted]) => !wanted || values[key as keyof Filters] === wanted,
  );
};

function ExportButton({ session, rows }: { session: Session; rows: SummaryRow[] }) {
  const exporting = useSubmit();
  const download = () =>
    void exporting.run(
      // Les noms sont tous lus avant d'écrire le fichier.
      async () => summaryCsv(rows, await loadNames(session, rows.flatMap(namedIds))),
      (csv) => downloadCsv(`affectations-${academicYearOf(new Date().toISOString())}.csv`, csv),
    );
  return (
    <>
      {exporting.error && (
        <Alert tone="error">Le fichier n’a pas été produit. {exporting.error.message}</Alert>
      )}
      <div className={styles.actions}>
        <Button onClick={download} loading={exporting.pending} disabled={rows.length === 0}>
          Exporter en CSV
        </Button>
        {rows.length === 0 && <span className={styles.muted}>Aucune ligne à exporter.</span>}
      </div>
    </>
  );
}

function Summary({ session, rows }: { session: Session; rows: SummaryRow[] }) {
  const [filters, setFilters] = useState(NO_FILTERS);
  const [target, setTarget] = useState<ReminderTarget>();
  const { notice, announce } = useNotice();
  const shown = rows.filter((row) => matches(row, filters));
  const name = useNames(session, rows.flatMap(namedIds));
  const supervisors = [...new Set(rows.map((row) => row.supervisorId))]
    .map((value) => ({ value, label: name(value) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'fr'));

  const filter = (
    key: keyof Filters,
    label: string,
    all: string,
    options: { value: string; label: string }[],
  ) => (
    <Select
      label={label}
      name={key}
      value={filters[key]}
      onChange={(event) => setFilters({ ...filters, [key]: event.target.value })}
      options={[{ value: '', label: all }, ...options]}
    />
  );

  return (
    <>
      {notice}
      <div className={styles.filters}>
        {filter('supervisorId', 'Encadrant', 'Tous les encadrants', supervisors)}
        {filter('domain', 'Domaine', 'Tous les domaines', optionsOf(DOMAIN_LABELS))}
        {filter('specialty', 'Spécialité', 'Toutes les spécialités', optionsOf(SPECIALTY_LABELS))}
        {filter('fileStatus', 'Dossier', 'Tous les dossiers', [
          { value: 'complete', label: 'Complets' },
          { value: 'incomplete', label: 'Incomplets' },
        ])}
        {filter('scheduled', 'Soutenance', 'Toutes', [
          { value: 'yes', label: 'Programmée' },
          { value: 'no', label: 'Non programmée' },
        ])}
      </div>
      <p role="status" className={styles.count}>
        {countOf(shown.length, 'affectation')}
      </p>
      <ExportButton session={session} rows={shown} />
      <DataTable
        caption="Récapitulatif des affectations"
        hideCaption
        rows={shown}
        getRowKey={(row) => row.assignmentId}
        emptyMessage={
          rows.length === 0
            ? 'Aucune affectation cette année.'
            : 'Aucune affectation ne correspond à ces filtres.'
        }
        columns={[
          {
            key: 'studentId',
            header: 'Étudiant',
            render: (row) => (
              <a href={pagePath(`/dossiers/${row.assignmentId}`)}>{name(row.studentId)}</a>
            ),
          },
          {
            key: 'specialty',
            header: 'Spécialité',
            render: (row) => (row.specialty ? SPECIALTY_LABELS[row.specialty] : ''),
          },
          {
            key: 'subjectTitle',
            header: 'Sujet',
            render: (row) => <a href={pagePath(`/sujets/${row.subjectId}`)}>{row.subjectTitle}</a>,
          },
          {
            key: 'domain',
            header: 'Domaine',
            render: (row) => (row.domain ? DOMAIN_LABELS[row.domain] : ''),
          },
          { key: 'supervisorId', header: 'Encadrant', render: (row) => name(row.supervisorId) },
          { key: 'assignedAt', header: 'Affecté le', render: (row) => formatDate(row.assignedAt) },
          {
            key: 'fileStatus',
            header: 'Dossier',
            render: (row) => (
              <>
                <FileStatus
                  file={{ status: row.fileStatus, missingDocuments: row.missingDocuments }}
                />
                {row.fileStatus === 'incomplete' && (
                  <p className={styles.text}>
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={`Relancer pour le dossier de ${name(row.studentId)}`}
                      onClick={() =>
                        setTarget({ fileId: row.assignmentId, student: name(row.studentId) })
                      }
                    >
                      Relancer
                    </Button>
                  </p>
                )}
              </>
            ),
          },
          {
            key: 'defense',
            header: 'Soutenance',
            render: ({ defense }) =>
              defense ? (
                <>
                  <a href={pagePath(`/soutenances/${defense.id}`)}>
                    {formatDateTime(defense.startsAt)}
                  </a>
                  <p className={styles.muted}>
                    {name(defense.roomId)}
                    {defense.presidentId && `, présidée par ${name(defense.presidentId)}`}
                  </p>
                </>
              ) : (
                'Non programmée'
              ),
          },
        ]}
      />
      <ReminderDialog target={target} onClose={() => setTarget(undefined)} onDone={announce} />
    </>
  );
}

function AssignmentSummary({ session }: { session: Session }) {
  const summary = useApi<List<SummaryRow>>(apiPath('/assignment-summary'));
  return (
    <>
      <PageHeader
        title="Récapitulatif des affectations"
        description="Les affectations de l’année, avec leur dossier et leur soutenance."
      />
      <FollowUpNav current="/suivi/affectations" />
      <Loaded resource={summary}>
        {({ items }) => <Summary session={session} rows={items} />}
      </Loaded>
    </>
  );
}

export function SummaryPage() {
  return (
    <Screen section="/suivi" allow={isAdmin}>
      {(session) => <AssignmentSummary session={session} />}
    </Screen>
  );
}
