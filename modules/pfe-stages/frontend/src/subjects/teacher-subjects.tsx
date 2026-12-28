'use client';

import { useState } from 'react';
import { DataTable, PageHeader } from '@estin/shell-ui';
import { formatDate } from '../lib/format';
import { apiPath } from '../lib/paths';
import { useApi, type List } from '../lib/use-api';
import { LinkButton } from '../ui/link-button';
import { Loaded } from '../ui/page-states';
import { Select } from '../ui/select';
import styles from '../ui/ui.module.css';
import { capacityColumn, statusColumn, titleColumn } from './columns';
import { ReuseButton } from './reuse-button';
import type { Subject, SubjectQuota } from './types';

function YearList({ quota, subjects }: { quota: SubjectQuota; subjects: Subject[] }) {
  const [year, setYear] = useState(quota.academicYear);
  const years = [...new Set([quota.academicYear, ...subjects.map((s) => s.academicYear)])]
    .sort()
    .reverse();
  const current = year === quota.academicYear;
  return (
    <>
      <p>
        Sujets soumis en {quota.academicYear} : {quota.used} sur {quota.limit}.{' '}
        {quota.used >= quota.limit
          ? 'La limite est atteinte : vous pouvez encore rédiger des brouillons.'
          : 'Un sujet compte dès sa soumission ; un refus libère sa place.'}
      </p>
      <div className={styles.filters}>
        <Select
          label="Année universitaire"
          name="academicYear"
          value={year}
          onChange={(event) => setYear(event.target.value)}
          options={years.map((value) => ({ value, label: value }))}
        />
      </div>
      <DataTable
        caption={`Mes sujets ${year}`}
        rows={subjects.filter((subject) => subject.academicYear === year)}
        getRowKey={(subject) => subject.id}
        emptyMessage={
          current
            ? 'Aucun sujet cette année. Créez-en un ou reprenez celui d’une année précédente.'
            : 'Aucun sujet cette année-là.'
        }
        columns={[
          titleColumn,
          statusColumn,
          capacityColumn,
          {
            key: 'updatedAt',
            header: 'Modifié le',
            render: (subject) => formatDate(subject.updatedAt),
          },
          ...(current
            ? []
            : [
                {
                  key: 'reuse',
                  header: 'Reprendre',
                  render: (subject: Subject) => <ReuseButton subject={subject} />,
                },
              ]),
        ]}
      />
    </>
  );
}

export function TeacherSubjects() {
  const subjects = useApi<List<Subject>>(apiPath('/subjects?academicYear=all'));
  const quota = useApi<SubjectQuota>(apiPath('/subjects/quota'));
  return (
    <>
      <PageHeader
        title="Mes sujets"
        description="Rédigez vos sujets, soumettez-les à la scolarité et suivez leur validation."
        actions={<LinkButton to="/sujets/nouveau">Nouveau sujet</LinkButton>}
      />
      <Loaded resource={quota}>
        {(places) => (
          <Loaded resource={subjects}>
            {({ items }) => <YearList quota={places} subjects={items} />}
          </Loaded>
        )}
      </Loaded>
    </>
  );
}
