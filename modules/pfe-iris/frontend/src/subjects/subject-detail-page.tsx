'use client';

import { useEffect, useState } from 'react';
import { Alert, Button, PageHeader, apiGet, apiSend, type ModulePageProps } from '@estin/shell-ui';
import { ApplyDialog } from '../applications/apply-dialog';
import type { Application } from '../applications/types';
import { extractFieldErrors, getErrorMessage, type FieldErrors } from '../lib/api-errors';
import { formatDate } from '../lib/format';
import { isAdmin, isTeacher, useIdentity } from '../lib/use-identity';
import { ModuleNav } from '../ui/module-nav';
import { ErrorState, LoadingState } from '../ui/page-states';
import styles from '../ui/ui.module.css';
import { canTeacherEdit, formatAvailability, formatCapacity } from './labels';
import { SubjectStatusBadge } from './status-badge';
import { SubjectDecisionPanel, type AdminAction } from './subject-decision-panel';
import { SubjectHistory } from './subject-history';
import { subjectsNavItems } from './subject-list-page';
import type { Subject, SubjectEvent, SubjectHistoryResponse } from './types';

export function SubjectDetailView({
  subject,
  history,
  viewer,
  submitting = false,
  actionError,
  actionFieldErrors,
  successMessage,
  onTeacherSubmit,
  onAdminAction,
  onStudentApply,
}: {
  subject: Subject;
  history: SubjectEvent[] | null;
  viewer: { role: 'student' | 'teacher' | 'admin'; isOwner: boolean };
  submitting?: boolean;
  actionError?: string | null;
  actionFieldErrors?: FieldErrors;
  successMessage?: string | null;
  onTeacherSubmit?: () => void;
  onAdminAction?: (action: AdminAction, comment: string | null) => void;
  onStudentApply?: () => void;
}) {
  return (
    <>
      {successMessage && (
        <Alert tone="success" title="Opération réussie">
          {successMessage}
        </Alert>
      )}
      {viewer.role === 'teacher' && viewer.isOwner && actionError && (
        <Alert tone="error" title="Action impossible">
          {actionError}
        </Alert>
      )}

      <div className={styles['detailGrid']}>
        <section className={styles['section']}>
          <div className={styles['cardHeader']}>
            <SubjectStatusBadge status={subject.status} />
            <span className={styles['cardMeta']}>
              {subject.domain} · Année {subject.academicYearId}
            </span>
          </div>

          <dl className={styles['definitionList']}>
            <div>
              <dt className={styles['definitionTerm']}>Description</dt>
              <dd className={styles['definitionValue']}>{subject.description}</dd>
            </div>
            <div>
              <dt className={styles['definitionTerm']}>Problématique</dt>
              <dd className={styles['definitionValue']}>{subject.problem}</dd>
            </div>
            <div>
              <dt className={styles['definitionTerm']}>Objectifs</dt>
              <dd className={styles['definitionValue']}>{subject.objectives}</dd>
            </div>
            <div>
              <dt className={styles['definitionTerm']}>Résultats attendus</dt>
              <dd className={styles['definitionValue']}>{subject.expectedResults}</dd>
            </div>
            {subject.prerequisites && (
              <div>
                <dt className={styles['definitionTerm']}>Compétences préalables</dt>
                <dd className={styles['definitionValue']}>{subject.prerequisites}</dd>
              </div>
            )}
            {subject.constraints && (
              <div>
                <dt className={styles['definitionTerm']}>Contraintes</dt>
                <dd className={styles['definitionValue']}>{subject.constraints}</dd>
              </div>
            )}
          </dl>

          {subject.technologies.length > 0 && (
            <div>
              <p className={styles['definitionTerm']}>Technologies / outils / méthodes</p>
              <ul className={styles['tagList']} aria-label="Technologies">
                {subject.technologies.map((tech) => (
                  <li key={tech} className={styles['tag']}>
                    {tech}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <aside className={styles['section']}>
          <h2 className={styles['sectionTitle']}>Informations</h2>
          <dl className={styles['definitionList']}>
            <div>
              <dt className={styles['definitionTerm']}>Encadrant</dt>
              <dd className={styles['definitionValue']}>{subject.supervisorId}</dd>
            </div>
            <div>
              <dt className={styles['definitionTerm']}>Capacité</dt>
              <dd className={styles['definitionValue']}>{formatCapacity(subject.capacity)}</dd>
            </div>
            <div>
              <dt className={styles['definitionTerm']}>Disponibilité</dt>
              <dd className={styles['definitionValue']}>
                {formatAvailability(subject.capacity, subject.activeAssignmentsCount)}
              </dd>
            </div>
            {typeof subject.activeAssignmentsCount === 'number' && (
              <div>
                <dt className={styles['definitionTerm']}>Étudiants affectés</dt>
                <dd className={styles['definitionValue']}>{subject.activeAssignmentsCount}</dd>
              </div>
            )}
            <div>
              <dt className={styles['definitionTerm']}>Créé le</dt>
              <dd className={styles['definitionValue']}>{formatDate(subject.createdAt)}</dd>
            </div>
            <div>
              <dt className={styles['definitionTerm']}>Mis à jour le</dt>
              <dd className={styles['definitionValue']}>{formatDate(subject.updatedAt)}</dd>
            </div>
          </dl>

          {viewer.role === 'teacher' && viewer.isOwner && canTeacherEdit(subject.status) && (
            <div className={styles['actions']}>
              <a
                className="ds-button ds-button--secondary"
                href={`/pfe-iris/sujets/${subject.id}/modifier`}
              >
                Modifier le sujet
              </a>
              {onTeacherSubmit && (
                <Button loading={submitting} onClick={onTeacherSubmit}>
                  Soumettre
                </Button>
              )}
            </div>
          )}

          {viewer.role === 'student' && (
            <div className={styles['actions']}>
              {subject.status === 'validated' && onStudentApply ? (
                <Button onClick={onStudentApply}>Candidater à ce sujet</Button>
              ) : (
                <p className={styles['cardMeta']}>Fiche en lecture seule.</p>
              )}
            </div>
          )}
        </aside>
      </div>

      {viewer.role === 'admin' && onAdminAction && (
        <div style={{ marginTop: 'var(--ds-space-4)' }}>
          <SubjectDecisionPanel
            status={subject.status}
            submitting={submitting}
            error={actionError}
            fieldErrors={actionFieldErrors}
            onAction={onAdminAction}
          />
        </div>
      )}

      {history !== null && (
        <div style={{ marginTop: 'var(--ds-space-4)' }}>
          <SubjectHistory events={history} />
        </div>
      )}
    </>
  );
}

export function SubjectDetailPage({ params }: ModulePageProps) {
  const id = params['id'] ?? '';
  const identity = useIdentity();
  const [loadState, setLoadState] = useState<
    | { kind: 'loading' }
    | { kind: 'ready'; subject: Subject; history: SubjectEvent[] | null }
    | { kind: 'error'; message: string }
  >({ kind: 'loading' });
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionFieldErrors, setActionFieldErrors] = useState<FieldErrors>({});
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [applyOpen, setApplyOpen] = useState(false);

  const user = identity.kind === 'ready' ? identity.user : null;
  const admin = user ? isAdmin(user) : false;
  const teacher = user ? isTeacher(user) : false;

  useEffect(() => {
    if (!user || !id) return;
    let active = true;
    const encodedId = encodeURIComponent(id);

    apiGet<Subject>(`/api/v1/pfe-iris/subjects/${encodedId}`)
      .then(async (subject) => {
        if (!active) return;
        let history: SubjectEvent[] | null = null;
        if (admin || (teacher && subject.supervisorId === user.personId)) {
          try {
            const response = await apiGet<SubjectHistoryResponse>(
              `/api/v1/pfe-iris/subjects/${encodedId}/history`,
            );
            history = response.data;
          } catch {
            history = [];
          }
        }
        if (active) setLoadState({ kind: 'ready', subject, history });
      })
      .catch((error: unknown) => {
        if (active) setLoadState({ kind: 'error', message: getErrorMessage(error) });
      });

    return () => {
      active = false;
    };
  }, [user, admin, teacher, id]);

  const reload = async (currentUserId: string, message: string) => {
    const encodedId = encodeURIComponent(id);
    const subject = await apiGet<Subject>(`/api/v1/pfe-iris/subjects/${encodedId}`);
    let history: SubjectEvent[] | null = null;
    if (admin || (teacher && subject.supervisorId === currentUserId)) {
      const response = await apiGet<SubjectHistoryResponse>(
        `/api/v1/pfe-iris/subjects/${encodedId}/history`,
      );
      history = response.data;
    }
    setLoadState({ kind: 'ready', subject, history });
    setSuccessMessage(message);
  };

  const handleTeacherSubmit = async () => {
    if (!user) return;
    setSubmitting(true);
    setActionError(null);
    setActionFieldErrors({});
    setSuccessMessage(null);
    try {
      await apiSend<Subject>(
        'POST',
        `/api/v1/pfe-iris/subjects/${encodeURIComponent(id)}/submission`,
      );
      await reload(user.personId, "Le sujet a été soumis à l'administration.");
    } catch (error: unknown) {
      setActionError(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminAction = async (action: AdminAction, comment: string | null) => {
    if (!user) return;
    setSubmitting(true);
    setActionError(null);
    setActionFieldErrors({});
    setSuccessMessage(null);
    const encodedId = encodeURIComponent(id);
    try {
      if (action === 'review') {
        await apiSend<Subject>('POST', `/api/v1/pfe-iris/subjects/${encodedId}/review`);
        await reload(user.personId, "Le sujet est désormais en cours d'examen.");
      } else if (action === 'closed') {
        await apiSend<Subject>('POST', `/api/v1/pfe-iris/subjects/${encodedId}/closure`, {
          comment,
        });
        await reload(user.personId, 'Le sujet a été clôturé.');
      } else {
        await apiSend<Subject>('POST', `/api/v1/pfe-iris/subjects/${encodedId}/decision`, {
          decision: action,
          comment,
        });
        await reload(user.personId, 'La décision a été enregistrée.');
      }
    } catch (error: unknown) {
      setActionFieldErrors(extractFieldErrors(error));
      setActionError(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const handleStudentApply = async (motivation: string) => {
    setSubmitting(true);
    setActionError(null);
    setActionFieldErrors({});
    setSuccessMessage(null);
    try {
      await apiSend<Application>(
        'POST',
        `/api/v1/pfe-iris/subjects/${encodeURIComponent(id)}/applications`,
        { motivation },
      );
      setApplyOpen(false);
      setSuccessMessage('Votre candidature a été enregistrée. Consultez-la dans « Candidatures ».');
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
        <PageHeader title="Détail du sujet" />
        <LoadingState />
      </>
    );
  }
  if (identity.kind === 'error') {
    return (
      <>
        <PageHeader title="Détail du sujet" />
        <ErrorState message={identity.message} />
      </>
    );
  }

  return (
    <>
      <ModuleNav items={subjectsNavItems(identity.user, '')} />
      <PageHeader
        title={loadState.kind === 'ready' ? loadState.subject.title : 'Détail du sujet'}
        actions={
          <a className="ds-button ds-button--secondary" href="/pfe-iris/sujets">
            Retour aux sujets
          </a>
        }
      />

      {loadState.kind === 'loading' && <LoadingState message="Chargement du sujet…" />}
      {loadState.kind === 'error' && <ErrorState message={loadState.message} />}
      {loadState.kind === 'ready' && (
        <>
          <SubjectDetailView
            subject={loadState.subject}
            history={loadState.history}
            viewer={{
              role: admin ? 'admin' : teacher ? 'teacher' : 'student',
              isOwner: loadState.subject.supervisorId === identity.user.personId,
            }}
            submitting={submitting}
            actionError={actionError}
            actionFieldErrors={actionFieldErrors}
            successMessage={successMessage}
            onTeacherSubmit={() => void handleTeacherSubmit()}
            onAdminAction={(action, comment) => void handleAdminAction(action, comment)}
            onStudentApply={() => {
              setActionError(null);
              setActionFieldErrors({});
              setApplyOpen(true);
            }}
          />
          <ApplyDialog
            open={applyOpen}
            subjectTitle={loadState.subject.title}
            submitting={submitting}
            error={actionError}
            fieldErrors={actionFieldErrors}
            onSubmit={(motivation) => void handleStudentApply(motivation)}
            onCancel={() => setApplyOpen(false)}
          />
        </>
      )}
    </>
  );
}
