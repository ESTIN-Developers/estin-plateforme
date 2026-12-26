'use client';

import { useState } from 'react';
import { DataTable, PageHeader } from '@estin/shell-ui';
import { academicYearOf } from '../lib/format';
import { apiPath, pagePath } from '../lib/paths';
import type { Session } from '../lib/session';
import { useApi, type List } from '../lib/use-api';
import { useNames } from '../lib/use-names';
import { Loaded } from '../ui/page-states';
import { Select } from '../ui/select';
import styles from '../ui/ui.module.css';
import {
  declaredColumn,
  organizationColumn,
  periodColumn,
  statusColumn,
  studentColumn,
} from './columns';
import { STATUS_LABELS } from './labels';
import { countryName } from './model';
import type { Internship } from './types';

/** `internships` arrive de l'API les déclarations en attente d'abord ; les filtres gardent l'ordre. */
function Declarations({ session, internships }: { session: Session; internships: Internship[] }) {
  const currentYear = academicYearOf(new Date().toISOString());
  const [year, setYear] = useState(currentYear);
  const [status, setStatus] = useState('');
  const years = [...new Set([currentYear, ...internships.map((item) => item.academicYear)])]
    .sort()
    .reverse();
  const ofYear = internships.filter((item) => !year || item.academicYear === year);
  const withStatus = (wanted: string) => ofYear.filter((item) => !wanted || item.status === wanted);
  const rows = withStatus(status);
  const name = useNames(
    session,
    rows.map((item) => item.studentId),
  );

  return (
    <>
      <div className={styles.filters}>
        <Select
          label="Année universitaire"
          name="academicYear"
          value={year}
          onChange={(event) => setYear(event.target.value)}
          options={[
            ...years.map((value) => ({ value, label: value })),
            { value: '', label: 'Toutes les années' },
          ]}
        />
        <Select
          label="État"
          name="status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          options={[
            { value: '', label: `Tous les états (${ofYear.length})` },
            ...Object.entries(STATUS_LABELS).map(([value, { label }]) => ({
              value,
              label: `${label} (${withStatus(value).length})`,
            })),
          ]}
        />
      </div>
      <DataTable
        caption="Déclarations de stage"
        hideCaption
        rows={rows}
        getRowKey={(item) => item.id}
        emptyMessage={
          ofYear.length === 0
            ? 'Aucune déclaration : les étudiants affectés à un PFE déclarent ici leur organisme d’accueil.'
            : 'Aucune déclaration dans cet état. Choisissez-en un autre.'
        }
        columns={[
          studentColumn(name),
          organizationColumn,
          {
            key: 'organizationCountry',
            header: 'Pays',
            render: (item) => countryName(item.organizationCountry),
          },
          periodColumn,
          statusColumn,
          declaredColumn,
          {
            key: 'agreement',
            header: 'Convention',
            render: (item) =>
              item.status === 'approved' && (
                <a href={pagePath(`/stages/${item.id}/convention`)}>Imprimer</a>
              ),
          },
        ]}
      />
    </>
  );
}

export function OfficeInternships({ session }: { session: Session }) {
  const internships = useApi<List<Internship>>(apiPath('/internships?academicYear=all'));
  return (
    <>
      <PageHeader
        title="Stages PFE"
        description="Validez les déclarations pour établir la convention, ou refusez-les avec un motif."
      />
      <Loaded resource={internships}>
        {({ items }) => <Declarations session={session} internships={items} />}
      </Loaded>
    </>
  );
}
