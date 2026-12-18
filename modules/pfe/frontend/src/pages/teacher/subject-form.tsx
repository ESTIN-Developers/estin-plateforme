'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Button, TextField } from '../../ui';
import {
  createSubject,
  updateSubject,
  type Campaign,
  type Subject,
  type SubjectInput,
} from '../../api';
import { FormErrorAlert } from '../../components/error-alert';
import { NO_FORM_ERRORS, formErrors, type FormErrors } from '../../errors';
import { formatNumber } from '../../format';
import { navigateTo } from '../../navigation';
import { PATHS, type SubjectOutcome } from '../../paths';

/** Champs du formulaire, nommés comme dans `SubjectInput` (chemins de `detail.fields`). */
const SUBJECT_FIELDS = [
  'title',
  'domain',
  'description',
  'problemStatement',
  'expectedResults',
  'technologies',
  'skills',
  'conditions',
  'capacity',
] as const;

type FieldName = (typeof SUBJECT_FIELDS)[number];

/** Libellés des champs, dans l'ordre du formulaire : récapitulatif des erreurs. */
const FIELD_LABELS: Record<FieldName, string> = {
  title: 'Titre',
  domain: 'Domaine',
  description: 'Description',
  problemStatement: 'Problématique',
  expectedResults: 'Résultats attendus',
  technologies: 'Technologies et outils',
  skills: 'Compétences souhaitées',
  conditions: 'Conditions particulières',
  capacity: "Nombre d'étudiants",
};

/** Problématique : 200 caractères au moins pour la soumission (le brouillon peut être plus court). */
const PROBLEM_MIN_LENGTH = 200;
/** Champs d'un seul texte ; les résultats attendus sont une liste (`results`). */
type TextFieldName = Exclude<FieldName, 'expectedResults'>;
type Values = Record<TextFieldName, string>;

/** Résultats attendus (`SubjectInput.expectedResults`) : dix au plus, 300 caractères chacun. */
const MAX_RESULTS = 10;
const RESULT_MAX_LENGTH = 300;

/**
 * Technologies séparées par des virgules, comme dans l'ancien formulaire (40 caractères chacune).
 * Les résultats attendus, eux, ont un champ chacun : un résultat peut contenir « ; » ou « , ».
 */
const TECHNOLOGIES_SEPARATOR = ',';

function initialValues(subject: Subject | undefined): Values {
  return {
    title: subject?.title ?? '',
    domain: subject?.domain ?? '',
    description: subject?.description ?? '',
    problemStatement: subject?.problemStatement ?? '',
    technologies: (subject?.technologies ?? []).join(`${TECHNOLOGIES_SEPARATOR} `),
    skills: subject?.skills ?? '',
    conditions: subject?.conditions ?? '',
    capacity: String(subject?.capacity ?? 1),
  };
}

/** Résultats enregistrés, tels quels ; au moins une ligne à remplir. */
function initialResults(subject: Subject | undefined): string[] {
  const results = subject?.expectedResults ?? [];
  return results.length > 0 ? [...results] : [''];
}

/** Texte vide → `null` (champ vidé ou non renseigné). */
const text = (value: string) => value.trim() || null;

/** Éléments non vides, débarrassés de leurs espaces ; `null` si aucun. */
function items(values: string[]): string[] | null {
  const kept = values.map((item) => item.trim()).filter(Boolean);
  return kept.length > 0 ? kept : null;
}

/** Corps de `createSubject` / `updateSubject` : tous les champs, vides compris (ils sont vidés). */
function toInput(values: Values, results: string[], submit: boolean): SubjectInput {
  const capacity = values.capacity.trim();
  return {
    title: text(values.title),
    domain: text(values.domain),
    description: text(values.description),
    problemStatement: text(values.problemStatement),
    expectedResults: items(results),
    technologies: items(values.technologies.split(TECHNOLOGIES_SEPARATOR)),
    skills: text(values.skills),
    conditions: text(values.conditions),
    ...(capacity ? { capacity: Number(capacity) } : {}),
    submit,
  };
}

export interface SubjectFormProps {
  /** Sujet modifié (brouillon ou à modifier) ; absent pour une proposition. */
  subject?: Subject;
  /** Campagne en cours (nombre maximal d'étudiants), `null` si indisponible. */
  campaign: Campaign | null;
  /** Domaines du catalogue, proposés à la saisie. */
  domains: string[];
  /** Action principale : « Soumettre à la scolarité », « Soumettre de nouveau ». */
  submitLabel: string;
  /** Enregistrement sans transmission : « Enregistrer le brouillon »… */
  saveLabel: string;
}

/**
 * Formulaire d'un sujet : proposition (`createSubject`) ou modification d'un brouillon ou d'un
 * sujet à modifier (`updateSubject`). « Soumettre » enregistre et transmet en un appel
 * (`submit: true`) ; l'API vérifie alors que le sujet est complet. Après l'enregistrement, retour à
 * la liste des sujets, qui confirme l'opération.
 */
export function SubjectForm({
  subject,
  campaign,
  domains,
  submitLabel,
  saveLabel,
}: SubjectFormProps) {
  const [values, setValues] = useState<Values>(() => initialValues(subject));
  const [results, setResults] = useState<string[]>(() => initialResults(subject));
  const [pending, setPending] = useState<'submit' | 'save' | null>(null);
  const [errors, setErrors] = useState<FormErrors>(NO_FORM_ERRORS);
  // Envois refusés : chacun amène le focus au premier champ en erreur (sinon au récapitulatif).
  const [refusals, setRefusals] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const domainListId = useId();

  useEffect(() => {
    if (refusals === 0) return;
    const invalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    (invalid ?? summaryRef.current)?.focus();
  }, [refusals]);

  const save = async (submit: boolean) => {
    setPending(submit ? 'submit' : 'save');
    setErrors(NO_FORM_ERRORS);
    try {
      const input = toInput(values, results, submit);
      let ref: string;
      if (subject) {
        await updateSubject(subject.ref, input);
        ref = subject.ref;
      } else {
        ref = (await createSubject(input)).ref;
      }
      const outcome: SubjectOutcome = submit
        ? 'soumis'
        : subject?.status === 'changes-requested'
          ? 'modifie'
          : 'brouillon';
      // La page change : le bouton reste « Chargement… » jusqu'à la liste.
      navigateTo(PATHS.teacherSubjectsAfter(outcome, ref));
    } catch (error) {
      setErrors(formErrors(error, SUBJECT_FIELDS));
      setPending(null);
      setRefusals((count) => count + 1);
    }
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void save(true);
  };

  const setResult = (index: number, value: string) =>
    setResults((current) => current.map((item, position) => (position === index ? value : item)));
  const addResult = () => setResults((current) => [...current, '']);
  const removeResult = (index: number) =>
    setResults((current) => current.filter((_, position) => position !== index));

  const field = (name: TextFieldName) => ({
    name,
    value: values[name],
    onChange: (event: { target: { value: string } }) =>
      setValues((current) => ({ ...current, [name]: event.target.value })),
    error: errors.fields[name],
  });

  const maxStudents = campaign?.maxStudentsPerSubject;

  return (
    <form
      ref={formRef}
      aria-label={subject ? `Sujet ${subject.ref}` : 'Nouveau sujet'}
      noValidate
      onSubmit={onSubmit}
    >
      <div ref={summaryRef} tabIndex={-1}>
        <FormErrorAlert
          errors={errors}
          title="Le sujet n'a pas été enregistré"
          fieldLabels={FIELD_LABELS}
        />
      </div>
      <TextField
        label="Titre"
        required
        maxLength={120}
        hint="120 caractères au maximum. Exigé même pour un brouillon."
        {...field('title')}
      />
      <TextField
        label="Domaine"
        maxLength={80}
        list={domainListId}
        hint="Le domaine du sujet, en principe le vôtre."
        {...field('domain')}
      />
      <datalist id={domainListId}>
        {domains.map((domain) => (
          <option key={domain} value={domain} />
        ))}
      </datalist>
      <TextField
        multiline
        rows={6}
        label="Description"
        maxLength={4000}
        hint="Le contexte, les données ou le matériel disponibles."
        {...field('description')}
      />
      <TextField
        multiline
        rows={5}
        label="Problématique"
        maxLength={2000}
        countMin={PROBLEM_MIN_LENGTH}
        hint={`Le problème à résoudre, en quelques phrases\u00a0: ${formatNumber(PROBLEM_MIN_LENGTH)} caractères au moins pour la soumission.`}
        {...field('problemStatement')}
      />
      <fieldset>
        <legend>Résultats attendus</legend>
        <p>
          Un résultat par champ, {formatNumber(RESULT_MAX_LENGTH)} caractères au maximum&#x202f;;
          dix résultats au plus.
        </p>
        {results.map((result, index) => (
          // Position comme clé : les champs sont contrôlés, leur texte suit l'état.
          <div key={index} className="repeat-item">
            {/* Une ligne par résultat : l'API refuse un saut de ligne dans un résultat attendu. */}
            <TextField
              label={`Résultat attendu ${index + 1}`}
              name="expectedResults"
              maxLength={RESULT_MAX_LENGTH}
              value={result}
              onChange={(event) => setResult(index, event.target.value)}
              // Erreur de la liste (`expectedResults`) sous le premier résultat.
              error={index === 0 ? errors.fields.expectedResults : undefined}
            />
            {results.length > 1 && (
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Retirer le résultat attendu ${index + 1}`}
                onClick={() => removeResult(index)}
              >
                Retirer
              </Button>
            )}
          </div>
        ))}
        <Button
          variant="secondary"
          size="sm"
          disabled={results.length >= MAX_RESULTS}
          onClick={addResult}
        >
          Ajouter un résultat
        </Button>
      </fieldset>
      <TextField
        label="Technologies et outils"
        hint="Séparés par des virgules. Quinze au maximum."
        {...field('technologies')}
      />
      <TextField
        multiline
        rows={3}
        label="Compétences souhaitées"
        maxLength={1000}
        {...field('skills')}
      />
      <TextField
        multiline
        rows={3}
        label="Conditions particulières"
        maxLength={1000}
        hint="Facultatif&nbsp;: convention, travail sur site, matériel. L'étudiant devra les accepter pour candidater."
        {...field('conditions')}
      />
      <TextField
        label="Nombre d'étudiants"
        type="number"
        inputMode="numeric"
        min={1}
        max={maxStudents}
        hint={
          maxStudents
            ? `De 1 à ${formatNumber(maxStudents)} selon le règlement.`
            : 'Au moins 1, selon le règlement.'
        }
        {...field('capacity')}
      />
      <Button type="submit" loading={pending === 'submit'} disabled={pending !== null}>
        {submitLabel}
      </Button>{' '}
      <Button
        variant="secondary"
        loading={pending === 'save'}
        disabled={pending !== null}
        onClick={() => void save(false)}
      >
        {saveLabel}
      </Button>{' '}
      <a href={PATHS.teacherSubjects}>Annuler</a>
    </form>
  );
}
