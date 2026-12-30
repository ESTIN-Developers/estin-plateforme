'use client';

import { useEffect, useState } from 'react';
import { Alert, DataTable, PageHeader, apiGet, type ModulePageProps } from '@estin/shell-ui';
import { ApplicationStatusBadge } from '../applications/status-badge';
import type { Application } from '../applications/types';
import { AssignmentStatusBadge } from '../assignments/status-badge';
import { getErrorMessage } from '../lib/api-errors';
import { formatDate } from '../lib/format';
import { isAdmin, useIdentity } from '../lib/use-identity';
import { subjectsNavItems } from '../subjects/subject-list-page';
import { ModuleNav } from '../ui/module-nav';
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from '../ui/page-states';
import styles from '../ui/ui.module.css';
import { ANOMALY_LABELS, type StudentSummaryResponse } from './types';

export function StudentSummaryView({ summary }: { summary: StudentSummaryResponse }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ds-space-4)' }}>
      <section className={styles['section']}>
        <h2 className={styles['sectionTitle']}>Anomalies détectées</h2>
        {summary.anomalies.length === 0 ? (
          <Alert tone="success" title="Aucune anomalie">
            Le dossier et les affectations de cet étudiant sont cohérents.
          </Alert>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ds-space-2)' }}>
            {summary.anomalies.map((anomaly) => (
              <Alert
                key={`${anomaly.code}-${anomaly.message}`}
                tone="warning"
                title={ANOMALY_LABELS[anomaly.code]}
              >
                {anomaly.message}
              </Alert>
            ))}
          </div>
        )}
      </section>

      <section className={styles['section']}>
        <h2 className={styles['sectionTitle']}>Affectation active</h2>
        {summary.assignment ? (
          <dl className={styles['definitionList']}>
            <div>
              <dt className={styles['definitionTerm']}>Statut</dt>
              <dd className={styles['definitionValue']}>
                <AssignmentStatusBadge status={summary.assignment.status} />
              </dd>
            </div>
            <div>
              <dt className={styles['definitionTerm']}>Sujet</dt>
              <dd className={styles['definitionValue']}>
                <a
                  className={styles['inlineLink']}
                  href={`/pfe-iris/sujets/${summary.assignment.subjectId}`}
                >
                  {summary.assignment.subjectId}
                </a>
              </dd>
            </div>
            <div>
              <dt className={styles['definitionTerm']}>Encadrant</dt>
              <dd className={styles['definitionValue']}>{summary.assignment.supervisorId}</dd>
            </div>
            <div>
              <dt className={styles['definitionTerm']}>Dossier PFE</dt>
              <dd className={styles['definitionValue']}>
                <a
                  className={styles['inlineLink']}
                  href={`/pfe-iris/dossiers/${summary.assignment.id}`}
                >
                  Consulter le dossier
                </a>
              </dd>
            </div>
          </dl>
        ) : (
          <EmptyState
            title="Aucune affectation active"
            description="Cet étudiant n’est pas encore affecté à un sujet pour l’année courante."
          />
        )}
      </section>

      <section className={styles['section']}>
        <h2 className={styles['sectionTitle']}>Historique des candidatures</h2>
        {summary.applications.length === 0 ? (
          <EmptyState
            title="Aucune candidature"
            description="Cet étudiant n’a pas encore soumis de candidature."
          />
        ) : (
          <DataTable<Application>
            caption="Candidatures de l'étudiant"
            rows={summary.applications}
            getRowKey={(row) => row.id}
            columns={[
              {
                key: 'subjectId',
                header: 'Sujet',
                render: (row) => (
                  <a className={styles['inlineLink']} href={`/pfe-iris/sujets/${row.subjectId}`}>
                    {row.subjectId}
                  </a>
                ),
              },
              {
                key: 'status',
                header: 'Statut',
                render: (row) => <ApplicationStatusBadge status={row.status} />,
              },
              { key: 'motivation', header: 'Motivation' },
              {
                key: 'createdAt',
                header: 'Date',
                render: (row) => formatDate(row.createdAt),
              },
            ]}
          />
        )}
      </section>
    </div>
  );
}

export function StudentSummaryPage({ params }: ModulePageProps) {
  const identity = useIdentity();
  const studentId = params['id'] ?? '';
  const [result, setResult] = useState<
    | { kind: 'loading' }
    | { kind: 'ready'; summary: StudentSummaryResponse }
    | { kind: 'error'; message: string }
  >({ kind: 'loading' });

  const user = identity.kind === 'ready' ? identity.user : null;
  const admin = user ? isAdmin(user) : false;

  useEffect(() => {
    if (!admin || !studentId) return;
    let active = true;
    apiGet<StudentSummaryResponse>(
      `/api/v1/pfe-iris/students/${encodeURIComponent(studentId)}/summary`,
    )
      .then((summary) => {
        if (active) setResult({ kind: 'ready', summary });
      })
      .catch((error: unknown) => {
        if (active) setResult({ kind: 'error', message: getErrorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [admin, studentId]);

  if (identity.kind === 'loading') {
    return (
      <>
        <PageHeader title="Suivi étudiant" />
        <LoadingState />
      </>
    );
  }
  if (identity.kind === 'error') {
    return (
      <>
        <PageHeader title="Suivi étudiant" />
        <ErrorState message={identity.message} />
      </>
    );
  }
  if (!admin) {
    return (
      <>
        <ModuleNav items={subjectsNavItems(identity.user, 'affectations')} />
        <PageHeader title="Suivi étudiant" />
        <ForbiddenState message="Cette synthèse est réservée à l’administration." />
      </>
    );
  }

  return (
    <>
      <ModuleNav items={subjectsNavItems(identity.user, 'affectations')} />
      <PageHeader
        title={`Suivi étudiant : ${studentId}`}
        description="Synthèse des candidatures, affectation active et anomalies détectées."
        actions={
          <a className="ds-button ds-button--secondary" href="/pfe-iris/affectations">
            Retour aux affectations
          </a>
        }
      />
      {result.kind === 'loading' && <LoadingState message="Chargement de la synthèse…" />}
      {result.kind === 'error' && <ErrorState message={result.message} />}
      {result.kind === 'ready' && <StudentSummaryView summary={result.summary} />}
    </>
  );
}
