'use client';

import { useState } from 'react';
import { Alert, PageHeader, apiSend } from '@estin/shell-ui';
import { extractFieldErrors, getErrorMessage, type FieldErrors } from '../lib/api-errors';
import { isTeacher, useIdentity } from '../lib/use-identity';
import { ModuleNav } from '../ui/module-nav';
import { ErrorState, ForbiddenState, LoadingState } from '../ui/page-states';
import { SubjectForm } from './subject-form';
import { subjectsNavItems } from './subject-list-page';
import type { Subject, SubjectWrite } from './types';

export function NewSubjectPage() {
  const identity = useIdentity();
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [saved, setSaved] = useState<{ subject: Subject; submitted: boolean } | null>(null);

  if (identity.kind === 'loading') {
    return (
      <>
        <PageHeader title="Proposer un sujet" />
        <LoadingState />
      </>
    );
  }
  if (identity.kind === 'error') {
    return (
      <>
        <PageHeader title="Proposer un sujet" />
        <ErrorState message={identity.message} />
      </>
    );
  }
  if (!isTeacher(identity.user)) {
    return (
      <>
        <ModuleNav items={subjectsNavItems(identity.user, '')} />
        <PageHeader title="Proposer un sujet" />
        <ForbiddenState message="Seuls les enseignants et chefs de département peuvent proposer un sujet." />
      </>
    );
  }

  const save = async (payload: SubjectWrite, shouldSubmit: boolean) => {
    setSubmitting(true);
    setFormError(null);
    setFieldErrors({});
    try {
      const created = await apiSend<Subject>('POST', '/api/v1/pfe-iris/subjects', payload);
      if (shouldSubmit) {
        try {
          const submitted = await apiSend<Subject>(
            'POST',
            `/api/v1/pfe-iris/subjects/${created.id}/submission`,
          );
          setSaved({ subject: submitted, submitted: true });
        } catch (submitError: unknown) {
          setSaved({ subject: created, submitted: false });
          setFormError(
            `Brouillon enregistré, mais la soumission a échoué : ${getErrorMessage(submitError)}`,
          );
        }
      } else {
        setSaved({ subject: created, submitted: false });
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
      <ModuleNav items={subjectsNavItems(identity.user, 'sujets/nouveau')} />
      <PageHeader
        title="Proposer un sujet"
        description="Enregistrez votre proposition en brouillon ou soumettez-la directement à l'administration."
      />

      {saved ? (
        <Alert
          tone={saved.submitted ? 'success' : 'info'}
          title={saved.submitted ? 'Sujet soumis' : 'Brouillon enregistré'}
        >
          <p>
            Le sujet « {saved.subject.title} » a été{' '}
            {saved.submitted
              ? "soumis à l'administration pour examen."
              : 'enregistré en brouillon.'}
          </p>
          {formError && <p>{formError}</p>}
          <p>
            <a href="/pfe-iris/sujets">Retour à mes sujets</a>
            {' · '}
            <a href={`/pfe-iris/sujets/${saved.subject.id}/modifier`}>Modifier le sujet</a>
          </p>
        </Alert>
      ) : (
        <SubjectForm
          submitting={submitting}
          formError={formError}
          fieldErrors={fieldErrors}
          onSaveDraft={(payload) => void save(payload, false)}
          onSubmitSubject={(payload) => void save(payload, true)}
        />
      )}
    </>
  );
}
