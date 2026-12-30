'use client';

import { useEffect, useState } from 'react';
import { Alert, PageHeader, apiGet, apiSend, type ModulePageProps } from '@estin/shell-ui';
import { extractFieldErrors, getErrorMessage, type FieldErrors } from '../lib/api-errors';
import { isTeacher, useIdentity } from '../lib/use-identity';
import { ModuleNav } from '../ui/module-nav';
import { ErrorState, ForbiddenState, LoadingState } from '../ui/page-states';
import { canTeacherEdit } from './labels';
import { SubjectForm, subjectToFormValues } from './subject-form';
import { subjectsNavItems } from './subject-list-page';
import type { Subject, SubjectEvent, SubjectHistoryResponse, SubjectWrite } from './types';

export function EditSubjectPage({ params }: ModulePageProps) {
  const id = params['id'] ?? '';
  const identity = useIdentity();
  const [loadState, setLoadState] = useState<
    | { kind: 'loading' }
    | { kind: 'ready'; subject: Subject; feedback: SubjectEvent | null }
    | { kind: 'error'; message: string }
  >({ kind: 'loading' });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [saved, setSaved] = useState<{ subject: Subject; submitted: boolean } | null>(null);

  const user = identity.kind === 'ready' ? identity.user : null;

  useEffect(() => {
    if (!user || !isTeacher(user) || !id) return;
    let active = true;
    Promise.all([
      apiGet<Subject>(`/api/v1/pfe-iris/subjects/${encodeURIComponent(id)}`),
      apiGet<SubjectHistoryResponse>(`/api/v1/pfe-iris/subjects/${encodeURIComponent(id)}/history`),
    ])
      .then(([subject, history]) => {
        if (!active) return;
        const latestRevise =
          [...history.data]
            .reverse()
            .find((event) => event.toStatus === 'to_revise' && event.comment) ?? null;
        setLoadState({ kind: 'ready', subject, feedback: latestRevise });
      })
      .catch((error: unknown) => {
        if (active) setLoadState({ kind: 'error', message: getErrorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [user, id]);

  if (identity.kind === 'loading') {
    return (
      <>
        <PageHeader title="Modifier le sujet" />
        <LoadingState />
      </>
    );
  }
  if (identity.kind === 'error') {
    return (
      <>
        <PageHeader title="Modifier le sujet" />
        <ErrorState message={identity.message} />
      </>
    );
  }
  if (!isTeacher(identity.user)) {
    return (
      <>
        <ModuleNav items={subjectsNavItems(identity.user, '')} />
        <PageHeader title="Modifier le sujet" />
        <ForbiddenState message="Seul l'enseignant propriétaire peut modifier un sujet." />
      </>
    );
  }

  const save = async (payload: SubjectWrite, shouldSubmit: boolean) => {
    setSubmitting(true);
    setFormError(null);
    setFieldErrors({});
    try {
      const updated = await apiSend<Subject>(
        'PUT',
        `/api/v1/pfe-iris/subjects/${encodeURIComponent(id)}`,
        payload,
      );
      if (shouldSubmit) {
        const submitted = await apiSend<Subject>(
          'POST',
          `/api/v1/pfe-iris/subjects/${encodeURIComponent(id)}/submission`,
        );
        setSaved({ subject: submitted, submitted: true });
      } else {
        setSaved({ subject: updated, submitted: false });
      }
    } catch (error: unknown) {
      setFieldErrors(extractFieldErrors(error));
      setFormError(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <ModuleNav items={subjectsNavItems(identity.user, '')} />
      <PageHeader
        title="Modifier le sujet"
        description="Mettez à jour votre proposition avant de la soumettre à nouveau."
      />

      {loadState.kind === 'loading' && <LoadingState message="Chargement du sujet…" />}
      {loadState.kind === 'error' && <ErrorState message={loadState.message} />}
      {loadState.kind === 'ready' && loadState.subject.supervisorId !== identity.user.personId && (
        <ForbiddenState message="Vous ne pouvez modifier que vos propres sujets." />
      )}
      {loadState.kind === 'ready' &&
        loadState.subject.supervisorId === identity.user.personId &&
        !canTeacherEdit(loadState.subject.status) && (
          <Alert tone="warning" title="Modification impossible">
            Seuls les sujets au statut « brouillon » ou « à modifier » peuvent être modifiés.
          </Alert>
        )}
      {loadState.kind === 'ready' &&
        loadState.subject.supervisorId === identity.user.personId &&
        canTeacherEdit(loadState.subject.status) &&
        (saved ? (
          <Alert
            tone={saved.submitted ? 'success' : 'info'}
            title={saved.submitted ? 'Sujet soumis' : 'Modifications enregistrées'}
          >
            <p>
              Le sujet « {saved.subject.title} » a été{' '}
              {saved.submitted ? "soumis à l'administration." : 'mis à jour.'}
            </p>
            <p>
              <a href="/pfe-iris/sujets">Retour à mes sujets</a>
            </p>
          </Alert>
        ) : (
          <SubjectForm
            initialValues={subjectToFormValues(loadState.subject)}
            adminFeedback={
              loadState.subject.status === 'to_revise' && loadState.feedback?.comment
                ? {
                    comment: loadState.feedback.comment,
                    actorId: loadState.feedback.actorId,
                    createdAt: loadState.feedback.createdAt,
                  }
                : null
            }
            submitting={submitting}
            formError={formError}
            fieldErrors={fieldErrors}
            cancelHref="/pfe-iris/sujets"
            onSaveDraft={(payload) => void save(payload, false)}
            onSubmitSubject={(payload) => void save(payload, true)}
          />
        ))}
    </>
  );
}
