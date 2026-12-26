'use client';

import { useRef, useState, type FormEvent } from 'react';
import { Alert, Button, TextField } from '../ui';
import { uploadDefenseReport, type Defense, type JuryDecision } from '../api';
import { NO_FORM_ERRORS, formErrors, type FormErrors } from '../errors';
import { JURY_DECISION_LABELS, formatDateTime } from '../format';
import { useErrorFocus } from '../submit-focus';
import { FormErrorAlert } from './error-alert';

const DECISIONS = Object.keys(JURY_DECISION_LABELS) as JuryDecision[];

/** Note affichée dans le champ : virgule décimale (l'API accepte « 15,5 » et « 15.5 »). */
const gradeText = (grade: number | null | undefined) =>
  grade === null || grade === undefined ? '' : String(grade).replace('.', ',');

/**
 * Dépôt du rapport de soutenance (décision, note, PDF) : par le président du jury (pages de
 * l'enseignant) ou par la scolarité à sa place. `onStart` efface le message du dépôt précédent ;
 * `onFiled` est appelé après un dépôt réussi (la page écrit son message et recharge).
 * Aucune décision n'est choisie d'avance (sauf celle d'un rapport déjà déposé, qu'il remplace) :
 * le dépôt la demande. `started` faux : la soutenance n'a pas commencé, le formulaire reste
 * visible mais désactivé, avec le moment où il s'ouvrira.
 */
export function DefenseReportForm({
  defense,
  started = true,
  onStart,
  onFiled,
}: {
  defense: Defense;
  /** La soutenance a commencé (lu au chargement de la page, jamais pendant le rendu). */
  started?: boolean;
  onStart: () => void;
  onFiled: () => void;
}) {
  const [decision, setDecision] = useState<JuryDecision | null>(defense.decision ?? null);
  const [grade, setGrade] = useState(gradeText(defense.grade));
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FormErrors>(NO_FORM_ERRORS);
  // Change après un dépôt réussi : le champ du fichier est recréé, vide, et un second clic ne
  // dépose pas une seconde version du même fichier. (`form.reset()` remettrait aussi la décision
  // et la note, contrôlées par React, à leur valeur initiale sans mettre l'état à jour.)
  const [fileField, setFileField] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  // Dépôt refusé : focus sur le premier champ en erreur, sinon sur le message de l'API (N-2) ;
  // dépôt réussi : la page affiche (et focalise) son message.
  useErrorFocus(errors, formRef, errorRef);
  const replaces = defense.status === 'report-filed';
  const label = replaces ? 'Remplacer le rapport' : 'Déposer le rapport';

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onStart();
    const form = event.currentTarget;
    const file = (form.elements.namedItem('file') as HTMLInputElement | null)?.files?.[0];
    const missing: Record<string, string> = {};
    if (!decision) missing.decision = 'Choisissez la décision du jury.';
    if (!file) missing.file = 'Choisissez le fichier PDF à déposer.';
    if (!decision || !file) {
      setErrors({ ...NO_FORM_ERRORS, fields: missing });
      return;
    }
    setPending(true);
    setErrors(NO_FORM_ERRORS);
    try {
      const text = grade.trim();
      await uploadDefenseReport(defense.ref, { decision, ...(text ? { grade: text } : {}), file });
      setFileField((current) => current + 1);
      onFiled();
    } catch (error) {
      setErrors(formErrors(error, ['decision', 'grade', 'file']));
    } finally {
      setPending(false);
    }
  };

  return (
    <form
      ref={formRef}
      aria-label={`${label} de la soutenance ${defense.ref}`}
      noValidate
      onSubmit={submit}
    >
      {started ? (
        <p>
          Selon le modèle de l&apos;école&nbsp;: observations du jury, décision, note. Le rapport se
          dépose à partir du début de la soutenance ({formatDateTime(defense.start)}).
        </p>
      ) : (
        <Alert tone="info" title="Le rapport se dépose à partir du début de la soutenance">
          Le formulaire s&apos;ouvrira le {formatDateTime(defense.start)}. Il demandera la décision
          du jury, la note et le rapport signé, selon le modèle de l&apos;école.
        </Alert>
      )}
      <FormErrorAlert ref={errorRef} errors={errors} title="Le dépôt n'a pas abouti" />
      <fieldset>
        <legend>Décision du jury</legend>
        {DECISIONS.map((value, index) => (
          <TextField
            key={value}
            label={JURY_DECISION_LABELS[value]}
            name="decision"
            type="radio"
            value={value}
            checked={decision === value}
            disabled={!started}
            onChange={() => setDecision(value)}
            // Un seul message pour le groupe, sous la dernière option.
            error={index === DECISIONS.length - 1 ? errors.fields.decision : undefined}
          />
        ))}
      </fieldset>
      <TextField
        label="Note sur 20"
        name="grade"
        inputMode="decimal"
        hint="Facultatif. Par exemple 15,5 (deux décimales au plus)."
        value={grade}
        disabled={!started}
        onChange={(event) => setGrade(event.target.value)}
        error={errors.fields.grade}
      />
      <TextField
        key={fileField}
        label="Rapport de soutenance signé (PDF)"
        name="file"
        type="file"
        accept="application/pdf,.pdf"
        disabled={!started}
        hint={
          replaces
            ? 'PDF. Il remplacera le rapport déjà déposé (une nouvelle version est conservée).'
            : 'PDF.'
        }
        error={errors.fields.file}
      />
      <Button type="submit" loading={pending} disabled={!started}>
        {label}
      </Button>
    </form>
  );
}
