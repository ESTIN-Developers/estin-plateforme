'use client';

import { useState } from 'react';
import { Alert, Button, TextField, apiSend } from '@estin/shell-ui';
import { apiPath, openPage } from '../lib/paths';
import { useSubmit } from '../lib/use-submit';
import { CheckboxGroup } from '../ui/checkbox';
import { Form } from '../ui/form';
import { LinkButton } from '../ui/link-button';
import { Select } from '../ui/select';
import { TextArea } from '../ui/text-area';
import styles from '../ui/ui.module.css';
import { DOMAIN_LABELS, SPECIALTY_LABELS, optionsOf } from './labels';
import type { Subject } from './types';

const TO_SUBMIT = 'Nécessaire pour soumettre.';

function valuesOf(subject: Subject | undefined) {
  const specialties: string[] = subject?.specialties ?? [];
  return {
    title: subject?.title ?? '',
    domain: subject?.domain ?? '',
    capacity: String(subject?.capacity ?? 1),
    specialties,
    description: subject?.description ?? '',
    problem: subject?.problem ?? '',
    objectives: subject?.objectives ?? '',
    technologies: subject?.technologies.join(', ') ?? '',
    prerequisites: subject?.prerequisites ?? '',
    constraints: subject?.constraints ?? '',
  };
}
type Values = ReturnType<typeof valuesOf>;

const contentOf = (values: Values) => ({
  ...values,
  domain: values.domain || null,
  capacity: Number(values.capacity),
  technologies: values.technologies
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean),
});

/** Rédaction d'un sujet ; sans `subject`, elle crée un brouillon. */
export function SubjectForm({ subject }: { subject?: Subject }) {
  const [values, setValues] = useState(() => valuesOf(subject));
  const [saved, setSaved] = useState(false);
  const saving = useSubmit();

  const field = (name: Exclude<keyof Values, 'specialties'>) => ({
    name,
    value: values[name],
    error: saving.fieldError(name),
    onChange: ({ target }: { target: { value: string } }) =>
      setValues((current) => ({ ...current, [name]: target.value })),
  });

  const save = () =>
    void saving.run(
      () =>
        subject
          ? apiSend<Subject>('PUT', apiPath(`/subjects/${subject.id}`), contentOf(values))
          : apiSend<Subject>('POST', apiPath('/subjects'), contentOf(values)),
      ({ id }) => {
        // La page se charge : un second envoi créerait un second brouillon.
        setSaved(true);
        openPage(`/sujets/${id}`);
      },
    );

  return (
    <Form submission={saving} onSubmit={save}>
      <TextField
        label="Titre"
        hint="Entre 5 et 200 caractères."
        required
        maxLength={200}
        {...field('title')}
      />
      <Select
        label="Domaine"
        hint={TO_SUBMIT}
        options={[{ value: '', label: 'Choisir un domaine' }, ...optionsOf(DOMAIN_LABELS)]}
        {...field('domain')}
      />
      <Select
        label="Nombre d’étudiants"
        options={['1', '2', '3'].map((value) => ({ value, label: value }))}
        {...field('capacity')}
      />
      <CheckboxGroup
        label="Spécialités"
        name="specialties"
        hint={`Les étudiants de ces spécialités voient le sujet. ${TO_SUBMIT}`}
        error={saving.fieldError('specialties')}
        options={optionsOf(SPECIALTY_LABELS)}
        value={values.specialties}
        onChange={(specialties) => setValues((current) => ({ ...current, specialties }))}
      />
      <TextArea
        label="Description"
        hint="Le contexte et le travail attendu, entre 20 et 5000 caractères."
        required
        rows={6}
        maxLength={5000}
        {...field('description')}
      />
      <TextArea
        label="Problématique"
        hint={`La question à laquelle le projet répond. ${TO_SUBMIT}`}
        maxLength={3000}
        {...field('problem')}
      />
      <TextArea
        label="Objectifs"
        hint={`Les livrables et résultats attendus. ${TO_SUBMIT}`}
        maxLength={3000}
        {...field('objectives')}
      />
      <TextField
        label="Technologies"
        hint={`Séparées par des virgules, 10 au maximum. ${TO_SUBMIT}`}
        {...field('technologies')}
      />
      <TextArea
        label="Prérequis"
        hint="Ce que l’étudiant doit déjà maîtriser."
        rows={3}
        maxLength={2000}
        {...field('prerequisites')}
      />
      <TextArea
        label="Contraintes"
        hint="Matériel, confidentialité, lieu."
        rows={3}
        maxLength={2000}
        {...field('constraints')}
      />
      {saving.error && <Alert tone="error">{saving.error.message}</Alert>}
      <div className={styles.actions}>
        <Button type="submit" loading={saving.pending || saved}>
          {subject ? 'Enregistrer les modifications' : 'Enregistrer le brouillon'}
        </Button>
        <LinkButton to={subject ? `/sujets/${subject.id}` : '/sujets'} variant="ghost">
          Annuler
        </LinkButton>
      </div>
    </Form>
  );
}
