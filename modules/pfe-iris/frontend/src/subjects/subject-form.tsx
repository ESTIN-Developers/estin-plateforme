'use client';

import { useState, type FormEvent } from 'react';
import { Alert, Button, TextField } from '@estin/shell-ui';
import type { FieldErrors } from '../lib/api-errors';
import { formatDateTime } from '../lib/format';
import { SelectField } from '../ui/select';
import { TextAreaField } from '../ui/text-area';
import styles from '../ui/ui.module.css';
import type { SubjectWrite } from './types';

export interface SubjectFormValues {
  title: string;
  domain: string;
  description: string;
  problem: string;
  objectives: string;
  expectedResults: string;
  technologiesText: string;
  prerequisites: string;
  constraints: string;
  capacity: string;
}

export const EMPTY_SUBJECT_FORM: SubjectFormValues = {
  title: '',
  domain: '',
  description: '',
  problem: '',
  objectives: '',
  expectedResults: '',
  technologiesText: '',
  prerequisites: '',
  constraints: '',
  capacity: '',
};

export function subjectToFormValues(subject: SubjectWrite): SubjectFormValues {
  return {
    title: subject.title,
    domain: subject.domain,
    description: subject.description,
    problem: subject.problem,
    objectives: subject.objectives,
    expectedResults: subject.expectedResults,
    technologiesText: subject.technologies.join(', '),
    prerequisites: subject.prerequisites ?? '',
    constraints: subject.constraints ?? '',
    capacity: subject.capacity === null ? '' : String(subject.capacity),
  };
}

export function formValuesToPayload(values: SubjectFormValues): SubjectWrite {
  const technologies = values.technologiesText
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

  return {
    title: values.title.trim(),
    domain: values.domain.trim(),
    description: values.description.trim(),
    problem: values.problem.trim(),
    objectives: values.objectives.trim(),
    expectedResults: values.expectedResults.trim(),
    technologies,
    prerequisites: values.prerequisites.trim() || null,
    constraints: values.constraints.trim() || null,
    capacity: values.capacity ? Number.parseInt(values.capacity, 10) : null,
  };
}

export interface SubjectFormProps {
  initialValues?: SubjectFormValues;
  adminFeedback?: { comment: string; createdAt?: string; actorId?: string } | null;
  submitting?: boolean;
  formError?: string | null;
  fieldErrors?: FieldErrors;
  cancelHref?: string;
  onSaveDraft: (payload: SubjectWrite) => void;
  onSubmitSubject: (payload: SubjectWrite) => void;
}

const CAPACITY_OPTIONS = [
  { value: '1', label: '1 étudiant' },
  { value: '2', label: '2 étudiants' },
  { value: '3', label: '3 étudiants' },
];

export function SubjectForm({
  initialValues = EMPTY_SUBJECT_FORM,
  adminFeedback,
  submitting = false,
  formError,
  fieldErrors = {},
  cancelHref = '/pfe-iris/sujets',
  onSaveDraft,
  onSubmitSubject,
}: SubjectFormProps) {
  const [values, setValues] = useState<SubjectFormValues>(initialValues);

  const set = (key: keyof SubjectFormValues) => (value: string) =>
    setValues((prev) => ({ ...prev, [key]: value }));

  const handleAction = (mode: 'draft' | 'submit') => (event: FormEvent) => {
    event.preventDefault();
    const payload = formValuesToPayload(values);
    if (mode === 'submit') {
      onSubmitSubject(payload);
    } else {
      onSaveDraft(payload);
    }
  };

  return (
    <form className={styles['form']} onSubmit={handleAction('draft')} noValidate>
      {adminFeedback && (
        <Alert tone="warning" title="Observations de l’administration">
          <p>{adminFeedback.comment}</p>
          {(adminFeedback.actorId || adminFeedback.createdAt) && (
            <p className={styles['cardMeta']}>
              {adminFeedback.actorId ? `Par ${adminFeedback.actorId}` : ''}
              {adminFeedback.actorId && adminFeedback.createdAt ? ' · ' : ''}
              {adminFeedback.createdAt ? `Le ${formatDateTime(adminFeedback.createdAt)}` : ''}
            </p>
          )}
        </Alert>
      )}

      {formError && (
        <Alert tone="error" title="Enregistrement impossible">
          {formError}
        </Alert>
      )}

      <div className={styles['formGrid']}>
        <TextField
          label="Titre du sujet"
          name="title"
          required
          value={values.title}
          onChange={(e) => set('title')(e.target.value)}
          error={fieldErrors['title']}
          hint="Entre 5 et 200 caractères."
        />
        <TextField
          label="Domaine"
          name="domain"
          required
          value={values.domain}
          onChange={(e) => set('domain')(e.target.value)}
          error={fieldErrors['domain']}
          hint="Ex. Génie logiciel, Cybersécurité, Science des données."
        />
      </div>

      <TextAreaField
        label="Description"
        name="description"
        required
        rows={4}
        value={values.description}
        onChange={(e) => set('description')(e.target.value)}
        error={fieldErrors['description']}
        hint="Au moins 10 caractères."
      />

      <div className={styles['formGrid']}>
        <TextAreaField
          label="Problématique"
          name="problem"
          required
          rows={4}
          value={values.problem}
          onChange={(e) => set('problem')(e.target.value)}
          error={fieldErrors['problem']}
        />
        <TextAreaField
          label="Objectifs"
          name="objectives"
          required
          rows={4}
          value={values.objectives}
          onChange={(e) => set('objectives')(e.target.value)}
          error={fieldErrors['objectives']}
        />
      </div>

      <TextAreaField
        label="Résultats attendus"
        name="expectedResults"
        required
        rows={3}
        value={values.expectedResults}
        onChange={(e) => set('expectedResults')(e.target.value)}
        error={fieldErrors['expectedResults']}
      />

      <div className={styles['formGrid']}>
        <TextField
          label="Technologies / outils / méthodes"
          name="technologies"
          value={values.technologiesText}
          onChange={(e) => set('technologiesText')(e.target.value)}
          error={fieldErrors['technologies']}
          hint="Séparez les éléments par des virgules (ex. Python, React, PostgreSQL)."
        />
        <SelectField
          label="Capacité éventuelle (1 à 3 étudiants)"
          name="capacity"
          placeholder="Non renseignée"
          options={CAPACITY_OPTIONS}
          value={values.capacity}
          onChange={(e) => set('capacity')(e.target.value)}
          error={fieldErrors['capacity']}
          hint="Laissez vide si aucune limite n'est fixée."
        />
      </div>

      <div className={styles['formGrid']}>
        <TextAreaField
          label="Compétences préalables"
          name="prerequisites"
          rows={3}
          value={values.prerequisites}
          onChange={(e) => set('prerequisites')(e.target.value)}
          error={fieldErrors['prerequisites']}
        />
        <TextAreaField
          label="Contraintes"
          name="constraints"
          rows={3}
          value={values.constraints}
          onChange={(e) => set('constraints')(e.target.value)}
          error={fieldErrors['constraints']}
        />
      </div>

      <div className={styles['actions']}>
        <Button type="button" loading={submitting} onClick={handleAction('submit')}>
          Soumettre à l&apos;administration
        </Button>
        <Button type="submit" variant="secondary" disabled={submitting}>
          Enregistrer en brouillon
        </Button>
        <a className="ds-button ds-button--ghost" href={cancelHref}>
          Annuler
        </a>
      </div>
    </form>
  );
}
