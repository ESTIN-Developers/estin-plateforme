'use client';

import { DataTable, PageHeader } from '@estin/shell-ui';
import { countOf, formatDate } from '../lib/format';
import { apiPath, pagePath } from '../lib/paths';
import type { Session } from '../lib/session';
import { useApi, type List } from '../lib/use-api';
import { useNames } from '../lib/use-names';
import { Loaded } from '../ui/page-states';
import styles from '../ui/ui.module.css';
import { useNotice } from '../ui/use-notice';
import { useApplicationFilters } from './filters';
import { rejectionReason } from './labels';
import { LimitForm } from './limit-form';
import { ApplicationStatusBadge } from './status-badge';
import type { Application, ApplicationSettings } from './types';

function YearApplications({
  session,
  applications,
}: {
  session: Session;
  applications: Application[];
}) {
  const { fields, rows } = useApplicationFilters(applications, { bySubject: true });
  const name = useNames(
    session,
    rows.flatMap((a) => [a.studentId, a.supervisorId]),
  );

  return (
    <>
      {fields}
      <p role="status" className={styles.count}>
        {countOf(rows.length, 'candidature')}
      </p>
      <DataTable
        caption="Candidatures de l’année"
        hideCaption
        rows={rows}
        getRowKey={(application) => application.id}
        emptyMessage={
          applications.length === 0
            ? 'Aucune candidature cette année.'
            : 'Aucune candidature ne correspond à ces filtres.'
        }
        columns={[
          { key: 'studentId', header: 'Étudiant', render: (a) => name(a.studentId) },
          {
            key: 'subjectTitle',
            header: 'Sujet',
            render: (a) => <a href={pagePath(`/sujets/${a.subjectId}`)}>{a.subjectTitle}</a>,
          },
          { key: 'supervisorId', header: 'Encadrant', render: (a) => name(a.supervisorId) },
          { key: 'createdAt', header: 'Envoyée le', render: (a) => formatDate(a.createdAt) },
          {
            key: 'status',
            header: 'État',
            render: (a) => {
              const reason = rejectionReason(a, 'staff');
              return (
                <>
                  <ApplicationStatusBadge status={a.status} />
                  {reason && <p className={styles.muted}>{reason}</p>}
                </>
              );
            },
          },
          {
            key: 'motivation',
            header: 'Motivation',
            render: (a) => (
              <details>
                <summary>Lire</summary>
                <p className={styles.text}>{a.motivation}</p>
              </details>
            ),
          },
        ]}
      />
    </>
  );
}

export function OfficeApplications({ session }: { session: Session }) {
  const applications = useApi<List<Application>>(apiPath('/applications'));
  const settings = useApi<ApplicationSettings>(apiPath('/applications/settings'));
  const { notice, announce } = useNotice();
  return (
    <>
      <PageHeader
        title="Candidatures"
        description="Les candidatures de l’année et la limite fixée aux étudiants."
      />
      {notice}
      <div className={styles.section}>
        <Loaded resource={applications}>
          {({ items }) => <YearApplications session={session} applications={items} />}
        </Loaded>
      </div>
      <section className={styles.section}>
        <h2>Limite par étudiant</h2>
        <Loaded resource={settings}>
          {(data) => <LimitForm settings={data} onDone={announce} />}
        </Loaded>
      </section>
    </>
  );
}
