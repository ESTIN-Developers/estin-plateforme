'use client';

import { useId, useState } from 'react';
import { Alert, Button, apiSend } from '@estin/shell-ui';
import { apiPath, openPage } from '../lib/paths';
import { isAdmin, type Session } from '../lib/session';
import { useApi } from '../lib/use-api';
import { useSubmit } from '../lib/use-submit';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { LinkButton } from '../ui/link-button';
import { TextArea } from '../ui/text-area';
import styles from '../ui/ui.module.css';
import { ReuseButton } from './reuse-button';
import { isAuthor, isEditable, isPending, missingForSubmission } from './rules';
import type { Subject, SubjectQuota } from './types';

interface Confirmation {
  title: string;
  body: string;
  confirm: string;
  done: string;
  danger?: true;
  reason?: true;
}

const CONFIRMATIONS = {
  submission: {
    title: 'Soumettre ce sujet ?',
    body: 'La scolarité va l’examiner. Vous ne pourrez plus le modifier, sauf s’il vous est renvoyé. Il compte dans votre limite annuelle de sujets.',
    confirm: 'Soumettre',
    done: 'Sujet soumis à la scolarité.',
  },
  deletion: {
    title: 'Supprimer ce brouillon ?',
    body: 'Le brouillon sera définitivement supprimé.',
    confirm: 'Supprimer',
    done: 'Brouillon supprimé.',
    danger: true,
  },
  approval: {
    title: 'Valider ce sujet ?',
    body: 'Les étudiants le verront immédiatement et l’enseignant sera prévenu.',
    confirm: 'Valider',
    done: 'Sujet validé et publié.',
  },
  change_request: {
    title: 'Renvoyer le sujet à l’enseignant',
    body: 'L’enseignant pourra le corriger puis le soumettre à nouveau.',
    confirm: 'Demander des modifications',
    done: 'Sujet renvoyé à l’enseignant.',
    reason: true,
  },
  rejection: {
    title: 'Refuser ce sujet',
    body: 'Le refus est définitif pour ce sujet.',
    confirm: 'Refuser',
    done: 'Sujet refusé.',
    danger: true,
    reason: true,
  },
} satisfies Record<string, Confirmation>;
type Action = keyof typeof CONFIRMATIONS;

/** Ce que le rôle de la personne et l'état du sujet permettent de faire. */
export function SubjectActions({
  session,
  subject,
  onDone,
}: {
  session: Session;
  subject: Subject;
  /** Le sujet a changé : message à afficher. */
  onDone: (message: string) => void;
}) {
  const author = isAuthor(session, subject);
  const editable = author && isEditable(subject.status);
  const decidable = isAdmin(session) && isPending(subject.status);
  const quota = useApi<SubjectQuota>(author ? apiPath('/subjects/quota') : null);
  const reusable = quota.data !== undefined && subject.academicYear !== quota.data.academicYear;
  const [action, setAction] = useState<Action>();
  const [reason, setReason] = useState('');
  const confirmation = useSubmit();
  const review = useSubmit();
  const missingId = useId();
  const missing = editable ? missingForSubmission(subject) : [];
  const path = apiPath(`/subjects/${subject.id}`);
  const dialog: Confirmation | undefined = action && CONFIRMATIONS[action];

  const open = (next: Action) => {
    setReason('');
    setAction(next);
  };

  const send = (chosen: Action) => {
    if (chosen === 'deletion') return apiSend('DELETE', path);
    if (chosen === 'submission') return apiSend('POST', `${path}/submission`);
    return apiSend('POST', `${path}/decision`, {
      decision: chosen,
      ...(chosen === 'approval' ? {} : { reason }),
    });
  };

  const confirm = (chosen: Action) =>
    void confirmation.run(
      () => send(chosen),
      () => {
        if (chosen === 'deletion') return openPage('/sujets');
        setAction(undefined);
        onDone(CONFIRMATIONS[chosen].done);
      },
    );

  if (!editable && !decidable && !reusable) return null;
  return (
    <>
      <div className={styles.actions}>
        {editable && (
          <>
            <Button
              disabled={missing.length > 0}
              aria-describedby={missing.length > 0 ? missingId : undefined}
              onClick={() => open('submission')}
            >
              {subject.status === 'draft' ? 'Soumettre' : 'Soumettre à nouveau'}
            </Button>
            <LinkButton to={`/sujets/${subject.id}/modifier`} variant="secondary">
              Modifier
            </LinkButton>
            {subject.status === 'draft' && (
              <Button variant="danger" onClick={() => open('deletion')}>
                Supprimer
              </Button>
            )}
          </>
        )}
        {decidable && (
          <>
            <Button onClick={() => open('approval')}>Valider</Button>
            <Button variant="secondary" onClick={() => open('change_request')}>
              Demander des modifications
            </Button>
            <Button variant="danger" onClick={() => open('rejection')}>
              Refuser
            </Button>
            {subject.status === 'submitted' && (
              <Button
                variant="ghost"
                loading={review.pending}
                onClick={() =>
                  void review.run(
                    () => apiSend('POST', `${path}/review`),
                    () => onDone('Sujet marqué en vérification.'),
                  )
                }
              >
                Commencer la vérification
              </Button>
            )}
          </>
        )}
        {reusable && <ReuseButton subject={subject} />}
      </div>
      {missing.length > 0 && (
        <p id={missingId} className={styles.muted}>
          À compléter avant de soumettre : {missing.join(', ')}.
        </p>
      )}
      {review.error && <Alert tone="error">{review.error.message}</Alert>}
      <ConfirmDialog
        open={action !== undefined}
        title={dialog?.title ?? ''}
        confirmLabel={dialog?.confirm ?? ''}
        danger={dialog?.danger ?? false}
        submission={confirmation}
        onConfirm={() => action && confirm(action)}
        onClose={() => setAction(undefined)}
      >
        <p>{dialog?.body}</p>
        {dialog?.reason && (
          <TextArea
            label="Motif"
            name="reason"
            hint="Au moins 10 caractères. L’enseignant le lira."
            required
            maxLength={2000}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            error={confirmation.fieldError('reason')}
          />
        )}
      </ConfirmDialog>
    </>
  );
}
