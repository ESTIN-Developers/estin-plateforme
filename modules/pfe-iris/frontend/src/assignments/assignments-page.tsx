'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Button, DataTable, PageHeader, apiGet, apiSend } from '@estin/shell-ui';
import type { Application, ApplicationListResponse } from '../applications/types';
import { extractFieldErrors, getErrorMessage, type FieldErrors } from '../lib/api-errors';
import { formatDate } from '../lib/format';
import { isAdmin, isTeacher, useIdentity } from '../lib/use-identity';
import { formatAvailability } from '../subjects/labels';
import { subjectsNavItems } from '../subjects/subject-list-page';
import type { Subject, SubjectListResponse } from '../subjects/types';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { ModuleNav } from '../ui/module-nav';
import { EmptyState, ErrorState, LoadingState } from '../ui/page-states';
import { SelectField } from '../ui/select';
import { TextAreaField } from '../ui/text-area';
import styles from '../ui/ui.module.css';
import { ASSIGNMENT_STATUS_OPTIONS, canCancelAssignment } from './labels';
import { AssignmentStatusBadge } from './status-badge';
import type { Assignment, AssignmentListResponse } from './types';

function labelOf(map: Record<string, Subject>, subjectId: string): string {
  return map[subjectId]?.title ?? subjectId;
}

export function TeacherAssignmentsView({
  assignments,
  acceptedApplications,
  subjectsById,
  submitting = false,
  onAssign,
}: {
  assignments: Assignment[];
  acceptedApplications: Application[];
  subjectsById: Record<string, Subject>;
  submitting?: boolean;
  onAssign?: (application: Application) => void;
}) {
  const assignedStudentIds = new Set(
    assignments.filter((a) => a.status === 'active').map((a) => a.studentId),
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ds-space-6)' }}>
      <section className={styles['section']}>
        <h2 className={styles['sectionTitle']}>Candidatures acceptées à affecter</h2>
        {acceptedApplications.length === 0 ? (
          <EmptyState
            title="Aucune candidature acceptée"
            description="Acceptez d’abord une candidature dans l’onglet Candidatures pour pouvoir formaliser une affectation."
          />
        ) : (
          <DataTable<Application>
            caption="Candidatures acceptées"
            rows={acceptedApplications}
            getRowKey={(row) => row.id}
            columns={[
              { key: 'studentId', header: 'Étudiant' },
              {
                key: 'subject',
                header: 'Sujet',
                render: (row) => (
                  <a className={styles['inlineLink']} href={`/pfe-iris/sujets/${row.subjectId}`}>
                    {labelOf(subjectsById, row.subjectId)}
                  </a>
                ),
              },
              {
                key: 'availability',
                header: 'Places',
                render: (row) => {
                  const s = subjectsById[row.subjectId];
                  return s ? formatAvailability(s.capacity, s.activeAssignmentsCount) : '—';
                },
              },
              {
                key: 'state',
                header: 'Situation',
                render: (row) =>
                  assignedStudentIds.has(row.studentId) ? 'Déjà affecté' : 'Disponible',
              },
              {
                key: 'actions',
                header: 'Action',
                render: (row) => {
                  const subject = subjectsById[row.subjectId];
                  const full =
                    subject !== undefined &&
                    subject.capacity !== null &&
                    (subject.activeAssignmentsCount ?? 0) >= subject.capacity;
                  if (assignedStudentIds.has(row.studentId)) {
                    return <span className={styles['cardMeta']}>Affecté</span>;
                  }
                  if (full) {
                    return <span className={styles['cardMeta']}>Capacité atteinte</span>;
                  }
                  return onAssign ? (
                    <Button size="sm" disabled={submitting} onClick={() => onAssign(row)}>
                      Affecter
                    </Button>
                  ) : null;
                },
              },
            ]}
          />
        )}
      </section>

      <section className={styles['section']}>
        <h2 className={styles['sectionTitle']}>Mes affectations</h2>
        {assignments.length === 0 ? (
          <EmptyState
            title="Aucune affectation enregistrée"
            description="Les étudiants affectés à vos sujets apparaîtront dans ce tableau."
          />
        ) : (
          <DataTable<Assignment>
            caption="Mes affectations"
            rows={assignments}
            getRowKey={(row) => row.id}
            columns={[
              { key: 'studentId', header: 'Étudiant' },
              {
                key: 'subject',
                header: 'Sujet',
                render: (row) => (
                  <a className={styles['inlineLink']} href={`/pfe-iris/sujets/${row.subjectId}`}>
                    {labelOf(subjectsById, row.subjectId)}
                  </a>
                ),
              },
              {
                key: 'status',
                header: 'Statut',
                render: (row) => <AssignmentStatusBadge status={row.status} />,
              },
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

export function AdminAssignmentsView({
  assignments,
  subjectsById,
  emptyFiltered,
  onReset,
  onCancel,
}: {
  assignments: Assignment[];
  subjectsById: Record<string, Subject>;
  emptyFiltered: boolean;
  onReset: () => void;
  onCancel?: (assignment: Assignment) => void;
}) {
  if (assignments.length === 0) {
    return (
      <EmptyState
        title={emptyFiltered ? 'Aucune affectation trouvée' : 'Aucune affectation enregistrée'}
        description={
          emptyFiltered
            ? 'Modifiez vos filtres pour afficher d’autres affectations.'
            : 'Les affectations confirmées par les enseignants apparaîtront ici.'
        }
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
    <DataTable<Assignment>
      caption="Toutes les affectations"
      rows={assignments}
      getRowKey={(row) => row.id}
      columns={[
        { key: 'studentId', header: 'Étudiant' },
        {
          key: 'subject',
          header: 'Sujet',
          render: (row) => (
            <a className={styles['inlineLink']} href={`/pfe-iris/sujets/${row.subjectId}`}>
              {labelOf(subjectsById, row.subjectId)}
            </a>
          ),
        },
        { key: 'supervisorId', header: 'Encadrant' },
        {
          key: 'status',
          header: 'Statut',
          render: (row) => <AssignmentStatusBadge status={row.status} />,
        },
        {
          key: 'cancelledReason',
          header: 'Motif d’annulation',
          render: (row) => row.cancelledReason ?? '—',
        },
        {
          key: 'createdAt',
          header: 'Date',
          render: (row) => formatDate(row.createdAt),
        },
        {
          key: 'actions',
          header: 'Action',
          render: (row) =>
            canCancelAssignment(row.status) && onCancel ? (
              <Button variant="danger" size="sm" onClick={() => onCancel(row)}>
                Annuler
              </Button>
            ) : (
              <span className={styles['cardMeta']}>—</span>
            ),
        },
      ]}
    />
  );
}

export function StudentAssignmentsView({
  assignments,
  subjectsById,
}: {
  assignments: Assignment[];
  subjectsById: Record<string, Subject>;
}) {
  if (assignments.length === 0) {
    return (
      <EmptyState
        title="Aucune affectation confirmée"
        description="Lorsque votre encadrant aura formalisé votre affectation, elle apparaîtra ici."
        action={
          <a className="ds-button ds-button--primary" href="/pfe-iris/candidatures">
            Voir mes candidatures
          </a>
        }
      />
    );
  }

  return (
    <DataTable<Assignment>
      caption="Mon affectation"
      rows={assignments}
      getRowKey={(row) => row.id}
      columns={[
        {
          key: 'subject',
          header: 'Sujet',
          render: (row) => (
            <a className={styles['inlineLink']} href={`/pfe-iris/sujets/${row.subjectId}`}>
              {labelOf(subjectsById, row.subjectId)}
            </a>
          ),
        },
        { key: 'supervisorId', header: 'Encadrant' },
        {
          key: 'status',
          header: 'Statut',
          render: (row) => <AssignmentStatusBadge status={row.status} />,
        },
        {
          key: 'createdAt',
          header: 'Date',
          render: (row) => formatDate(row.createdAt),
        },
      ]}
    />
  );
}

interface FilterValues {
  status: string;
  subjectId: string;
}

const EMPTY_FILTERS: FilterValues = { status: '', subjectId: '' };

export function AssignmentsPage() {
  const identity = useIdentity();
  const [draftFilters, setDraftFilters] = useState<FilterValues>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<FilterValues>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [result, setResult] = useState<
    | { kind: 'loading' }
    | { kind: 'ready'; response: AssignmentListResponse }
    | { kind: 'error'; message: string }
  >({ kind: 'loading' });
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [acceptedApps, setAcceptedApps] = useState<Application[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionFieldErrors, setActionFieldErrors] = useState<FieldErrors>({});
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Assignment | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelLocalError, setCancelLocalError] = useState<string | null>(null);

  const user = identity.kind === 'ready' ? identity.user : null;
  const admin = user ? isAdmin(user) : false;
  const teacher = user ? isTeacher(user) : false;

  useEffect(() => {
    if (!user) return;
    let active = true;
    const params = new URLSearchParams({ page: String(page), pageSize: '20' });
    if (appliedFilters.status) params.set('status', appliedFilters.status);
    if (appliedFilters.subjectId) params.set('subjectId', appliedFilters.subjectId);

    apiGet<AssignmentListResponse>(`/api/v1/pfe-iris/assignments?${params.toString()}`)
      .then((response) => {
        if (active) setResult({ kind: 'ready', response });
      })
      .catch((error: unknown) => {
        if (active) setResult({ kind: 'error', message: getErrorMessage(error) });
      });

    return () => {
      active = false;
    };
  }, [user, page, appliedFilters, refreshKey]);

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

    if (teacher && !admin) {
      apiGet<ApplicationListResponse>('/api/v1/pfe-iris/applications?status=accepted&pageSize=100')
        .then((res) => {
          if (active) setAcceptedApps(res.data);
        })
        .catch(() => {
          if (active) setAcceptedApps([]);
        });
    }

    return () => {
      active = false;
    };
  }, [user, admin, teacher, refreshKey]);

  const subjectsById: Record<string, Subject> = {};
  for (const s of subjects) subjectsById[s.id] = s;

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

  const handleAssign = async (application: Application) => {
    setSubmitting(true);
    setActionError(null);
    setSuccessMessage(null);
    try {
      await apiSend<Assignment>('POST', '/api/v1/pfe-iris/assignments', {
        applicationId: application.id,
      });
      setSuccessMessage(`L'étudiant ${application.studentId} a été affecté au sujet.`);
      setRefreshKey((k) => k + 1);
    } catch (error: unknown) {
      setActionError(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    const trimmed = cancelReason.trim();
    if (trimmed.length < 5) {
      setCancelLocalError("Le motif d'annulation doit contenir au moins 5 caractères.");
      return;
    }
    setCancelLocalError(null);
    setSubmitting(true);
    setActionError(null);
    setActionFieldErrors({});
    setSuccessMessage(null);
    try {
      await apiSend<Assignment>(
        'POST',
        `/api/v1/pfe-iris/assignments/${encodeURIComponent(cancelTarget.id)}/cancellation`,
        { reason: trimmed },
      );
      setCancelTarget(null);
      setCancelReason('');
      setSuccessMessage("L'affectation a été annulée.");
      setRefreshKey((k) => k + 1);
    } catch (error: unknown) {
      setActionFieldErrors(extractFieldErrors(error));
      setActionError(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  if (identity.kind === 'loading') {
    return (
      <>
        <PageHeader title="Affectations" />
        <LoadingState />
      </>
    );
  }
  if (identity.kind === 'error') {
    return (
      <>
        <PageHeader title="Affectations" />
        <ErrorState message={identity.message} />
      </>
    );
  }

  const title = admin
    ? 'Supervision des affectations'
    : teacher
      ? 'Affecter les étudiants'
      : 'Mon affectation';
  const hasActiveFilters = Boolean(appliedFilters.status || appliedFilters.subjectId);

  return (
    <>
      <ModuleNav items={subjectsNavItems(identity.user, 'affectations')} />
      <PageHeader
        title={title}
        description={
          admin
            ? 'Consultez, filtrez ou annulez les affectations avec motif.'
            : teacher
              ? 'Formalisez l’affectation des étudiants dont la candidature a été acceptée.'
              : 'Consultez l’état de votre affectation de PFE.'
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

      {(admin || teacher) && (
        <form className={styles['filters']} onSubmit={handleSearch} role="search">
          <SelectField
            label="Statut"
            name="status"
            placeholder="Tous les statuts"
            options={ASSIGNMENT_STATUS_OPTIONS}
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
          <div className={styles['filterActions']}>
            <Button type="submit">Filtrer</Button>
            <Button variant="secondary" onClick={handleReset}>
              Réinitialiser
            </Button>
          </div>
        </form>
      )}

      {result.kind === 'loading' && <LoadingState message="Chargement des affectations…" />}
      {result.kind === 'error' && <ErrorState message={result.message} />}
      {result.kind === 'ready' && (
        <>
          {admin ? (
            <AdminAssignmentsView
              assignments={result.response.data}
              subjectsById={subjectsById}
              emptyFiltered={hasActiveFilters}
              onReset={handleReset}
              onCancel={(assignment) => {
                setCancelReason('');
                setCancelLocalError(null);
                setActionFieldErrors({});
                setCancelTarget(assignment);
              }}
            />
          ) : teacher ? (
            <TeacherAssignmentsView
              assignments={result.response.data}
              acceptedApplications={acceptedApps}
              subjectsById={subjectsById}
              submitting={submitting}
              onAssign={(application) => void handleAssign(application)}
            />
          ) : (
            <StudentAssignmentsView
              assignments={result.response.data}
              subjectsById={subjectsById}
            />
          )}

          {result.response.pagination.totalPages > 1 && (
            <div className={styles['pagination']}>
              <span>
                Page {result.response.pagination.page} sur {result.response.pagination.totalPages} (
                {result.response.pagination.total} affectation(s))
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
        open={cancelTarget !== null}
        title="Annuler cette affectation ?"
        confirmLabel="Confirmer l'annulation"
        confirmVariant="danger"
        loading={submitting}
        onConfirm={() => void confirmCancel()}
        onCancel={() => setCancelTarget(null)}
      >
        <p>
          Étudiant : <strong>{cancelTarget?.studentId}</strong>. Cette action est auditée.
        </p>
        <TextAreaField
          label="Motif d'annulation"
          name="reason"
          required
          rows={3}
          value={cancelReason}
          onChange={(e) => {
            setCancelReason(e.target.value);
            if (cancelLocalError) setCancelLocalError(null);
          }}
          error={cancelLocalError ?? actionFieldErrors['reason']}
          hint="Entre 5 et 1000 caractères."
        />
      </ConfirmDialog>
    </>
  );
}
