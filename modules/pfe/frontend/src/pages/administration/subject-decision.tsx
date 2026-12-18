'use client';

import { useRef, useState, type FormEvent } from 'react';
import { Button, TextField } from '../../ui';
import {
  rejectSubject,
  requestSubjectChanges,
  startSubjectReview,
  validateSubject,
  type Subject,
} from '../../api';
import { FormErrorAlert } from '../../components/error-alert';
import { NO_FORM_ERRORS, formErrors, type FormErrors } from '../../errors';
import { formatDate, formatNumber, nameLabel } from '../../format';
import { useErrorFocus, useFocusOnOpen, useReturnFocus } from '../../submit-focus';

/** Remarque d'une demande de modifications et motif d'un refus : 10 à 2 000 caractères (contrat). */
const TEXT_MAX_LENGTH = 2000;

type Mode = 'decide' | 'changes' | 'reject';

/** Jour `AAAA-MM-JJ` dans une semaine (date limite proposée), lu au clic, jamais au rendu. */
function inOneWeek(): string {
  const date = new Date();
  date.setDate(date.getDate() + 7);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Décision sur un sujet soumis ou en vérification : valider et publier (action principale),
 * demander des modifications (remarque et date limite de resoumission), refuser (motif), ou prendre
 * le sujet en charge. Un formulaire ouvert remplace les boutons et reçoit le focus sur son titre ;
 * « Annuler » y revient et rend le focus au bouton qui l'avait ouvert (N3-2).
 * `onDecided` reçoit le message de réussite (la page l'affiche et recharge le sujet).
 */
export function SubjectDecision({
  subject,
  onStart,
  onDecided,
}: {
  subject: Subject;
  onStart: () => void;
  onDecided: (message: string) => void;
}) {
  const [mode, setMode] = useState<Mode>('decide');
  const [dueDate, setDueDate] = useState('');
  const [pending, setPending] = useState<'validate' | 'review' | null>(null);
  const [errors, setErrors] = useState<FormErrors | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  // Décision refusée : focus sur le message de l'API (N-2).
  useErrorFocus(errors, null, errorRef);
  // Formulaire annulé : les boutons reviennent, celui qui l'avait ouvert reprend le focus (N3-2).
  const changesButton = useRef<HTMLButtonElement>(null);
  const rejectButton = useRef<HTMLButtonElement>(null);
  const backToChanges = useReturnFocus(mode === 'decide', changesButton);
  const backToReject = useReturnFocus(mode === 'decide', rejectButton);

  const act = async (kind: 'validate' | 'review') => {
    onStart();
    setErrors(null);
    setPending(kind);
    try {
      if (kind === 'validate') {
        await validateSubject(subject.ref);
        onDecided(
          `Le sujet ${subject.ref} est validé et publié au catalogue. L'enseignant est prévenu par un avis.`,
        );
      } else {
        await startSubjectReview(subject.ref);
        onDecided(`Le sujet ${subject.ref} est en vérification.`);
      }
    } catch (error) {
      setErrors(formErrors(error));
    } finally {
      setPending(null);
    }
  };

  const open = (next: Mode) => {
    onStart();
    setErrors(null);
    if (next === 'changes') setDueDate(inOneWeek());
    setMode(next);
  };

  // Décision enregistrée : retour aux boutons (la page recharge le sujet et son statut).
  const decided = (message: string) => {
    setMode('decide');
    onDecided(message);
  };

  if (mode === 'changes') {
    return (
      <ChangeRequestForm
        subject={subject}
        initialDueDate={dueDate}
        onCancel={() => {
          backToChanges();
          setMode('decide');
        }}
        onDecided={decided}
      />
    );
  }
  if (mode === 'reject') {
    return (
      <RejectionForm
        subject={subject}
        onCancel={() => {
          backToReject();
          setMode('decide');
        }}
        onDecided={decided}
      />
    );
  }
  return (
    <>
      {errors && (
        <FormErrorAlert
          ref={errorRef}
          errors={errors}
          title="La décision n'a pas été enregistrée"
        />
      )}
      <p>
        <Button
          loading={pending === 'validate'}
          disabled={pending !== null}
          onClick={() => void act('validate')}
        >
          Valider et publier
        </Button>{' '}
        <Button
          ref={changesButton}
          variant="secondary"
          disabled={pending !== null}
          onClick={() => open('changes')}
        >
          Demander des modifications
        </Button>{' '}
        <Button
          ref={rejectButton}
          variant="danger"
          disabled={pending !== null}
          onClick={() => open('reject')}
        >
          Refuser le sujet
        </Button>
      </p>
      {subject.status === 'submitted' && (
        <p>
          <Button
            variant="ghost"
            size="sm"
            loading={pending === 'review'}
            disabled={pending !== null}
            onClick={() => void act('review')}
          >
            Marquer comme en vérification
          </Button>
        </p>
      )}
    </>
  );
}

function ChangeRequestForm({
  subject,
  initialDueDate,
  onCancel,
  onDecided,
}: {
  subject: Subject;
  initialDueDate: string;
  onCancel: () => void;
  onDecided: (message: string) => void;
}) {
  const [remark, setRemark] = useState('');
  const [dueDate, setDueDate] = useState(initialDueDate);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FormErrors>(NO_FORM_ERRORS);
  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useErrorFocus(errors, formRef, errorRef);
  // Le formulaire remplace les boutons : le focus va à son titre (N3-2).
  useFocusOnOpen(heading);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrors(NO_FORM_ERRORS);
    setPending(true);
    try {
      await requestSubjectChanges(subject.ref, { remark: remark.trim(), dueDate });
      onDecided(
        `La demande de modifications est envoyée à l'enseignant\u00a0: sujet ${subject.ref} à resoumettre avant le ${formatDate(dueDate)}.`,
      );
    } catch (error) {
      setErrors(formErrors(error, ['remark', 'dueDate']));
      setPending(false);
    }
  };

  return (
    <form
      ref={formRef}
      aria-label={`Demander des modifications du sujet ${subject.ref}`}
      noValidate
      onSubmit={submit}
    >
      <h3 ref={heading} tabIndex={-1}>
        Demander des modifications
      </h3>
      <FormErrorAlert ref={errorRef} errors={errors} title="La demande n'a pas été envoyée" />
      <TextField
        multiline
        rows={4}
        label="Ce que l'enseignant doit modifier"
        name="remark"
        required
        hint={`${nameLabel(subject.supervisor)} recevra ce texte tel quel et pourra soumettre de nouveau. De 10 à ${formatNumber(TEXT_MAX_LENGTH)} caractères.`}
        maxLength={TEXT_MAX_LENGTH}
        value={remark}
        onChange={(event) => setRemark(event.target.value)}
        error={errors.fields.remark}
      />
      <TextField
        label="À resoumettre avant le"
        name="dueDate"
        type="date"
        required
        value={dueDate}
        onChange={(event) => setDueDate(event.target.value)}
        error={errors.fields.dueDate}
      />
      <Button type="submit" variant="secondary" loading={pending}>
        Envoyer la demande
      </Button>{' '}
      <Button variant="ghost" disabled={pending} onClick={onCancel}>
        Annuler
      </Button>
    </form>
  );
}

function RejectionForm({
  subject,
  onCancel,
  onDecided,
}: {
  subject: Subject;
  onCancel: () => void;
  onDecided: (message: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FormErrors>(NO_FORM_ERRORS);
  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useErrorFocus(errors, formRef, errorRef);
  // Le formulaire remplace les boutons : le focus va à son titre (N3-2).
  useFocusOnOpen(heading);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrors(NO_FORM_ERRORS);
    setPending(true);
    try {
      await rejectSubject(subject.ref, { reason: reason.trim() });
      onDecided(`Le sujet ${subject.ref} est refusé. L'enseignant a reçu le motif par un avis.`);
    } catch (error) {
      setErrors(formErrors(error, ['reason']));
      setPending(false);
    }
  };

  return (
    <form ref={formRef} aria-label={`Refuser le sujet ${subject.ref}`} noValidate onSubmit={submit}>
      <h3 ref={heading} tabIndex={-1}>
        Refuser le sujet
      </h3>
      <p>
        L&apos;enseignant recevra le motif et ne pourra pas soumettre ce sujet de nouveau. Pour une
        simple correction, demandez plutôt des modifications.
      </p>
      <FormErrorAlert ref={errorRef} errors={errors} title="Le refus n'a pas été enregistré" />
      <TextField
        multiline
        rows={4}
        label="Motif du refus"
        name="reason"
        required
        hint={`De 10 à ${formatNumber(TEXT_MAX_LENGTH)} caractères.`}
        maxLength={TEXT_MAX_LENGTH}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        error={errors.fields.reason}
      />
      <Button type="submit" variant="danger" loading={pending}>
        Refuser le sujet
      </Button>{' '}
      <Button variant="ghost" disabled={pending} onClick={onCancel}>
        Annuler
      </Button>
    </form>
  );
}
