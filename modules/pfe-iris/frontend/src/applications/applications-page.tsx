'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Button, DataTable, PageHeader, TextField, apiGet, apiSend } from '@estin/shell-ui';
import { getErrorMessage } from '../lib/api-errors';
import { formatDate } from '../lib/format';
import { isAdmin, isTeacher, useIdentity } from '../lib/use-identity';
import { subjectsNavItems } from '../subjects/subject-list-page';
import type { Subject, SubjectListResponse } from '../subjects/types';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { ModuleNav } from '../ui/module-nav';
import { EmptyState, ErrorState, LoadingState } from '../ui/page-states';
import { SelectField } from '../ui/select';
import { TextAreaField } from '../ui/text-area';
import styles from '../ui/ui.module.css';
import {
  APPLICATION_STATUS_OPTIONS,
  DEFAULT_MAX_APPLICATIONS,
  canDecideApplication,
  canWithdrawApplication,
  countActiveApplications,
} from './labels';
import { ApplicationStatusBadge } from './status-badge';
import type { Application, ApplicationListResponse } from './types';

function subjectTitle(subjectMap: Record<string, string>, subjectId: string): string {
  return subjectMap[subjectId] ?? subjectId;
}

export function StudentApplicationsView({
  applications,
  allOwnApplications,
  subjectTitles,
  emptyFiltered,
  onReset,
  onWithdraw,
}: {
  applications: Application[];
  allOwnApplications: Application[];
  subjectTitles: Record<string, string>;
  emptyFiltered: boolean;
  onReset: () => void;
  onWithdraw?: (application: Application) => void;
}) {
  const activeCount = countActiveApplications(allOwnApplications);

  return (
    <>
      <div className={styles['kpiRow']}>
        <div className={styles['kpiCard']}>
          <p className={styles['kpiValue']}>
            {activeCount} / {DEFAULT_MAX_APPLICATIONS}
          </p>
          <p className={styles['kpiLabel']}>Candidatures actives (en attente / acceptées)</p>
        </div>
      </div>

      {applications.length === 0 ? (
        <EmptyState
          title={emptyFiltered ? 'Aucune candidature trouvée' : 'Aucune candidature déposée'}
          description={
            emptyFiltered
              ? 'Modifiez vos filtres pour afficher d’autres candidatures.'
              : 'Explorez le catalogue des sujets validés pour déposer votre première candidature.'
          }
          action={
            emptyFiltered ? (
              <Button variant="secondary" onClick={onReset}>
                Réinitialiser les filtres
              </Button>
            ) : (
              <a className="ds-button ds-button--primary" href="/pfe-iris/sujets">
                Explorer le catalogue
              </a>
            )
          }
        />
      ) : (
        <DataTable<Application>
          caption="Mes candidatures"
          rows={applications}
          getRowKey={(row) => row.id}
          columns={[
            {
              key: 'subject',
              header: 'Sujet',
              render: (row) => (
                <a className={styles['inlineLink']} href={`/pfe-iris/sujets/${row.subjectId}`}>
                  {subjectTitle(subjectTitles, row.subjectId)}
                </a>
              ),
            },
            {
              key: 'createdAt',
              header: 'Date',
              render: (row) => formatDate(row.createdAt),
            },
            {
              key: 'motivation',
              header: 'Motivation',
              render: (row) =>
                row.motivation.length > 80 ? `${row.motivation.slice(0, 77)}…` : row.motivation,
            },
            {
              key: 'status',
              header: 'Statut',
              render: (row) => <ApplicationStatusBadge status={row.status} />,
            },
            {
              key: 'actions',
              header: 'Action',
              render: (row) =>
                canWithdrawApplication(row.status) && onWithdraw ? (
                  <Button variant="danger" size="sm" onClick={() => onWithdraw(row)}>
                    Retirer
                  </Button>
                ) : (
                  <span className={styles['cardMeta']}>—</span>
                ),
            },
          ]}
        />
      )}
    </>
  );
}

export function TeacherApplicationsView({
  applications,
  subjectTitles,
  emptyFiltered,
  onReset,
  onDecide,
}: {
  applications: Application[];
  subjectTitles: Record<string, string>;
  emptyFiltered: boolean;
  onReset: () => void;
  onDecide?: (application: Application, decision: 'accepted' | 'rejected') => void;
}) {
  const pendingCount = applications.filter((a) => a.status === 'pending').length;

  return (
    <>
      <div className={styles['kpiRow']}>
        <div className={styles['kpiCard']}>
          <p className={styles['kpiValue']}>{pendingCount}</p>
          <p className={styles['kpiLabel']}>En attente (sur cette page)</p>
        </div>
      </div>

      {applications.length === 0 ? (
        <EmptyState
          title={emptyFiltered ? 'Aucune candidature trouvée' : 'Aucune candidature reçue'}
          description={
            emptyFiltered
              ? 'Modifiez vos filtres pour afficher d’autres demandes.'
              : 'Les candidatures déposées sur vos sujets validés apparaîtront ici.'
          }
          action={
            emptyFiltered ? (
              <Button variant="secondary" onClick={onReset}>
                Réinitialiser les filtres
              </Button>
            ) : undefined
          }
        />
      ) : (
        <DataTable<Application>
          caption="Candidatures reçues"
          rows={applications}
          getRowKey={(row) => row.id}
          columns={[
            { key: 'studentId', header: 'Étudiant' },
            {
              key: 'subject',
              header: 'Sujet',
              render: (row) => (
                <a className={styles['inlineLink']} href={`/pfe-iris/sujets/${row.subjectId}`}>
                  {subjectTitle(subjectTitles, row.subjectId)}
                </a>
              ),
            },
            {
              key: 'createdAt',
              header: 'Date',
              render: (row) => formatDate(row.createdAt),
            },
            { key: 'motivation', header: 'Motivation' },
            {
              key: 'status',
              header: 'Statut',
              render: (row) => <ApplicationStatusBadge status={row.status} />,
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (row) =>
                canDecideApplication(row.status) && onDecide ? (
                  <div className={styles['actions']}>
                    <Button size="sm" onClick={() => onDecide(row, 'accepted')}>
                      Accepter
                    </Button>
                    <Button variant="danger" size="sm" onClick={() => onDecide(row, 'rejected')}>
                      Refuser
                    </Button>
                  </div>
                ) : (
                  <span className={styles['cardMeta']}>—</span>
                ),
            },
          ]}
        />
      )}
    </>
  );
}

export function AdminApplicationsView({
  applications,
  subjectTitles,
  emptyFiltered,
  onReset,
}: {
  applications: Application[];
  subjectTitles: Record<string, string>;
  emptyFiltered: boolean;
  onReset: () => void;
}) {
  if (applications.length === 0) {
    return (
      <EmptyState
        title={emptyFiltered ? 'Aucune candidature trouvée' : 'Aucune candidature enregistrée'}
        action={
          emptyFiltered ? (
            <Button variant="secondary" onClick={onReset}>
              Réinitialiser les filtres
            </Button>
          ) : undefined
        }
      />
    );
  }

  return (
    <DataTable<Application>
      caption="Toutes les candidatures"
      rows={applications}
      getRowKey={(row) => row.id}
      columns={[
        { key: 'studentId', header: 'Étudiant' },
        {
          key: 'subject',
          header: 'Sujet',
          render: (row) => (
            <a className={styles['inlineLink']} href={`/pfe-iris/sujets/${row.subjectId}`}>
              {subjectTitle(subjectTitles, row.subjectId)}
            </a>
          ),
        },
        {
          key: 'createdAt',
          header: 'Date',
          render: (row) => formatDate(row.createdAt),
        },
        {
          key: 'status',
          header: 'Statut',
          render: (row) => <ApplicationStatusBadge status={row.status} />,
        },
      ]}
    />
  );
}

interface FilterValues {
  status: string;
  subjectId: string;
  studentId: string;
}

const EMPTY_FILTERS: FilterValues = { status: '', subjectId: '', studentId: '' };

export function ApplicationsPage() {
  const identity = useIdentity();
  const [draftFilters, setDraftFilters] = useState<FilterValues>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<FilterValues>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [result, setResult] = useState<
    | { kind: 'loading' }
    | { kind: 'ready'; response: ApplicationListResponse }
    | { kind: 'error'; message: string }
  >({ kind: 'loading' });
  const [allOwnApplications, setAllOwnApplications] = useState<Application[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [withdrawTarget, setWithdrawTarget] = useState<Application | null>(null);
  const [decisionTarget, setDecisionTarget] = useState<{
    application: Application;
    decision: 'accepted' | 'rejected';
  } | null>(null);
  const [decisionComment, setDecisionComment] = useState('');

  const user = identity.kind === 'ready' ? identity.user : null;
  const admin = user ? isAdmin(user) : false;
  const teacher = user ? isTeacher(user) : false;

  useEffect(() => {
    if (!user) return;
    let active = true;
    const params = new URLSearchParams({ page: String(page), pageSize: '20' });
    if (appliedFilters.status) params.set('status', appliedFilters.status);
    if (appliedFilters.subjectId) params.set('subjectId', appliedFilters.subjectId);
    if ((admin || teacher) && appliedFilters.studentId.trim()) {
      params.set('studentId', appliedFilters.studentId.trim());
    }

    apiGet<ApplicationListResponse>(`/api/v1/pfe-iris/applications?${params.toString()}`)
      .then((response) => {
        if (active) setResult({ kind: 'ready', response });
      })
      .catch((error: unknown) => {
        if (active) setResult({ kind: 'error', message: getErrorMessage(error) });
      });

    return () => {
      active = false;
    };
  }, [user, admin, teacher, page, appliedFilters, refreshKey]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const subjectParams = new URLSearchParams({ pageSize: '100' });
    if (teacher && !admin) subjectParams.set('supervisorId', user.personId);

    apiGet<SubjectListResponse>(`/api/v1/pfe-iris/subjects?${subjectParams.toString()}`)
      .then((res) => {
        if (active) setSubjects(res.data);
      })
      .catch(() => {
        if (active) setSubjects([]);
      });

    if (!admin && !teacher) {
      apiGet<ApplicationListResponse>('/api/v1/pfe-iris/applications?pageSize=100')
        .then((res) => {
          if (active) setAllOwnApplications(res.data);
        })
        .catch(() => {
          if (active) setAllOwnApplications([]);
        });
    }

    return () => {
      active = false;
    };
  }, [user, admin, teacher, refreshKey]);

  const subjectTitles: Record<string, string> = {};
  for (const s of subjects) subjectTitles[s.id] = s.title;

  const handleSearch = (event: FormEvent) => {
    event.preventDefault();
    setResult({ kind: 'loading' });
    setPage(1);
    setAppliedFilters({ ...draftFilters });
  };

  const handleReset = () => {
    setResult({ kind: 'loading' });
    setDraftFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
    setPage(1);
  };

  const confirmWithdraw = async () => {
    if (!withdrawTarget) return;
    setSubmitting(true);
    setActionError(null);
    setSuccessMessage(null);
    try {
      await apiSend<Application>(
        'POST',
        `/api/v1/pfe-iris/applications/${encodeURIComponent(withdrawTarget.id)}/withdrawal`,
      );
      setWithdrawTarget(null);
      setSuccessMessage('La candidature a été retirée.');
      setRefreshKey((k) => k + 1);
    } catch (error: unknown) {
      setActionError(getErrorMessage(error));
      setWithdrawTarget(null);
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDecision = async () => {
    if (!decisionTarget) return;
    setSubmitting(true);
    setActionError(null);
    setSuccessMessage(null);
    try {
      await apiSend<Application>(
        'POST',
        `/api/v1/pfe-iris/applications/${encodeURIComponent(decisionTarget.application.id)}/decision`,
        {
          decision: decisionTarget.decision,
          comment: decisionComment.trim() || null,
        },
      );
      const label = decisionTarget.decision === 'accepted' ? 'acceptée' : 'refusée';
      setDecisionTarget(null);
      setDecisionComment('');
      setSuccessMessage(`La candidature a été ${label}.`);
      setRefreshKey((k) => k + 1);
    } catch (error: unknown) {
      setActionError(getErrorMessage(error));
      setDecisionTarget(null);
    } finally {
      setSubmitting(false);
    }
  };

  if (identity.kind === 'loading') {
    return (
      <>
        <PageHeader title="Candidatures" />
        <LoadingState />
      </>
    );
  }
  if (identity.kind === 'error') {
    return (
      <>
        <PageHeader title="Candidatures" />
        <ErrorState message={identity.message} />
      </>
    );
  }

  const title = admin
    ? 'Supervision des candidatures'
    : teacher
      ? 'Candidatures reçues'
      : 'Mes candidatures';
  const hasActiveFilters = Boolean(
    appliedFilters.status || appliedFilters.subjectId || appliedFilters.studentId,
  );

  return (
    <>
      <ModuleNav items={subjectsNavItems(identity.user, 'candidatures')} />
      <PageHeader
        title={title}
        description={
          admin
            ? 'Consultez l’ensemble des candidatures déposées sur la plateforme.'
            : teacher
              ? 'Acceptez ou refusez les candidatures reçues sur vos sujets.'
              : 'Suivez vos candidatures et retirez une demande tant qu’elle est en attente.'
        }
      />

      {successMessage && (
        <Alert tone="success" title="Opération réussie">
          {successMessage}
        </Alert>
      )}
      {actionError && (
        <Alert tone="error" title="Action impossible">
          {actionError}
        </Alert>
      )}

      <form className={styles['filters']} onSubmit={handleSearch} role="search">
        <SelectField
          label="Statut"
          name="status"
          placeholder="Tous les statuts"
          options={APPLICATION_STATUS_OPTIONS}
          value={draftFilters.status}
          onChange={(e) => setDraftFilters((prev) => ({ ...prev, status: e.target.value }))}
        />
        <SelectField
          label="Sujet"
          name="subjectId"
          placeholder="Tous les sujets"
          options={subjects.map((s) => ({ value: s.id, label: s.title }))}
          value={draftFilters.subjectId}
          onChange={(e) => setDraftFilters((prev) => ({ ...prev, subjectId: e.target.value }))}
        />
        {(admin || teacher) && (
          <TextField
            label="Identifiant étudiant"
            name="studentId"
            placeholder="Ex. etu-0083"
            value={draftFilters.studentId}
            onChange={(e) => setDraftFilters((prev) => ({ ...prev, studentId: e.target.value }))}
          />
        )}
        <div className={styles['filterActions']}>
          <Button type="submit">Filtrer</Button>
          <Button variant="secondary" onClick={handleReset}>
            Réinitialiser
          </Button>
        </div>
      </form>

      {result.kind === 'loading' && <LoadingState message="Chargement des candidatures…" />}
      {result.kind === 'error' && <ErrorState message={result.message} />}
      {result.kind === 'ready' && (
        <>
          {admin ? (
            <AdminApplicationsView
              applications={result.response.data}
              subjectTitles={subjectTitles}
              emptyFiltered={hasActiveFilters}
              onReset={handleReset}
            />
          ) : teacher ? (
            <TeacherApplicationsView
              applications={result.response.data}
              subjectTitles={subjectTitles}
              emptyFiltered={hasActiveFilters}
              onReset={handleReset}
              onDecide={(application, decision) => {
                setDecisionComment('');
                setDecisionTarget({ application, decision });
              }}
            />
          ) : (
            <StudentApplicationsView
              applications={result.response.data}
              allOwnApplications={
                allOwnApplications.length > 0 ? allOwnApplications : result.response.data
              }
              subjectTitles={subjectTitles}
              emptyFiltered={hasActiveFilters}
              onReset={handleReset}
              onWithdraw={(application) => setWithdrawTarget(application)}
            />
          )}

          {result.response.pagination.totalPages > 1 && (
            <div className={styles['pagination']}>
              <span>
                Page {result.response.pagination.page} sur {result.response.pagination.totalPages} (
                {result.response.pagination.total} candidature(s))
              </span>
              <div className={styles['actions']}>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => {
                    setResult({ kind: 'loading' });
                    setPage((p) => Math.max(1, p - 1));
                  }}
                >
                  Précédent
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= result.response.pagination.totalPages}
                  onClick={() => {
                    setResult({ kind: 'loading' });
                    setPage((p) => Math.min(result.response.pagination.totalPages, p + 1));
                  }}
                >
                  Suivant
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={withdrawTarget !== null}
        title="Retirer cette candidature ?"
        confirmLabel="Confirmer le retrait"
        confirmVariant="danger"
        loading={submitting}
        onConfirm={() => void confirmWithdraw()}
        onCancel={() => setWithdrawTarget(null)}
      >
        <p>
          Votre candidature pour «{' '}
          {withdrawTarget ? subjectTitle(subjectTitles, withdrawTarget.subjectId) : ''} » passera au
          statut « retirée ». Vous pourrez recandidater ultérieurement si le sujet reste ouvert.
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        open={decisionTarget !== null}
        title={
          decisionTarget?.decision === 'accepted'
            ? 'Accepter cette candidature ?'
            : 'Refuser cette candidature ?'
        }
        confirmLabel={decisionTarget?.decision === 'accepted' ? 'Accepter' : 'Refuser'}
        confirmVariant={decisionTarget?.decision === 'rejected' ? 'danger' : 'primary'}
        loading={submitting}
        onConfirm={() => void confirmDecision()}
        onCancel={() => setDecisionTarget(null)}
      >
        <p>
          Étudiant : <strong>{decisionTarget?.application.studentId}</strong>
        </p>
        <TextAreaField
          label="Commentaire (facultatif)"
          name="comment"
          rows={3}
          value={decisionComment}
          onChange={(e) => setDecisionComment(e.target.value)}
        />
      </ConfirmDialog>
    </>
  );
}
