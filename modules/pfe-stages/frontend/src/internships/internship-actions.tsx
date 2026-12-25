'use client';

import { useState } from 'react';
import { Button, apiSend } from '@estin/shell-ui';
import { apiPath } from '../lib/paths';
import { isAdmin, type Session } from '../lib/session';
import { useSubmit } from '../lib/use-submit';
import { Checkbox } from '../ui/checkbox';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { LinkButton } from '../ui/link-button';
import { TextArea } from '../ui/text-area';
import styles from '../ui/ui.module.css';
import { HOME_COUNTRY } from './model';
import type { Internship } from './types';

const CONFIRMATIONS = {
  withdrawal: {
    title: 'Retirer cette déclaration ?',
    body: 'La scolarité ne l’examinera plus. Vous pourrez déclarer un autre stage pour votre PFE.',
    confirm: 'Retirer la déclaration',
    done: 'Déclaration retirée.',
    danger: true,
  },
  approval: {
    title: 'Valider cette déclaration ?',
    body: 'La convention de stage pourra être imprimée et signée. L’étudiant sera prévenu.',
    confirm: 'Valider',
    done: 'Déclaration validée.',
    danger: false,
  },
  rejection: {
    title: 'Refuser cette déclaration ?',
    body: 'L’étudiant sera prévenu avec le motif et pourra déclarer un autre stage.',
    confirm: 'Refuser',
    done: 'Déclaration refusée.',
    danger: true,
  },
} as const;
type Action = keyof typeof CONFIRMATIONS;

/** Ce que le rôle de la personne et l'état de la déclaration permettent de faire. */
export function InternshipActions({
  session,
  internship,
  onDone,
}: {
  session: Session;
  internship: Internship;
  /** La déclaration a changé : message à afficher. */
  onDone: (message: string) => void;
}) {
  const pending = internship.status === 'submitted';
  const correctable = pending && internship.studentId === session.personId;
  const decidable = pending && isAdmin(session);
  const printable = internship.status === 'approved';
  const abroad = internship.organizationCountry !== HOME_COUNTRY;
  const [action, setAction] = useState<Action>();
  const [reason, setReason] = useState('');
  const [partnershipConfirmed, setPartnershipConfirmed] = useState(false);
  const confirmation = useSubmit();
  const path = apiPath(`/internships/${internship.id}`);
  const dialog = action && CONFIRMATIONS[action];

  const open = (next: Action) => {
    setReason('');
    setPartnershipConfirmed(false);
    setAction(next);
  };

  const send = (chosen: Action) => {
    if (chosen === 'withdrawal') return apiSend('POST', `${path}/withdrawal`);
    return apiSend('POST', `${path}/decision`, {
      decision: chosen,
      ...(chosen === 'rejection' ? { reason } : {}),
      ...(chosen === 'approval' && abroad ? { partnershipConfirmed } : {}),
    });
  };

  const confirm = (chosen: Action) =>
    void confirmation.run(
      () => send(chosen),
      () => {
        setAction(undefined);
        onDone(CONFIRMATIONS[chosen].done);
      },
    );

  if (!correctable && !decidable && !printable) return null;
  return (
    <>
      <div className={styles.actions}>
        {correctable && (
          <>
            <LinkButton to={`/stages/${internship.id}/modifier`}>Corriger</LinkButton>
            <Button variant="secondary" onClick={() => open('withdrawal')}>
              Retirer
            </Button>
          </>
        )}
        {decidable && (
          <>
            <Button onClick={() => open('approval')}>Valider</Button>
            <Button variant="danger" onClick={() => open('rejection')}>
              Refuser
            </Button>
          </>
        )}
        {printable && (
          <LinkButton to={`/stages/${internship.id}/convention`}>Imprimer la convention</LinkButton>
        )}
      </div>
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
        {action === 'approval' && abroad && (
          <>
            <p>
              Ce stage est à l’étranger : sans accord de partenariat signé au préalable entre
              l’ESTIN et l’organisme, il ne peut pas être validé (art. 2 de la convention).
            </p>
            <Checkbox
              label="Un accord de partenariat est signé avec cet organisme"
              name="partnershipConfirmed"
              checked={partnershipConfirmed}
              onChange={(event) => setPartnershipConfirmed(event.target.checked)}
            />
          </>
        )}
        {action === 'rejection' && (
          <TextArea
            label="Motif du refus"
            name="reason"
            hint="De 10 à 2000 caractères. L’étudiant le lira."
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
