'use client';

import { useId, useState } from 'react';
import { Button, apiSend } from '@estin/shell-ui';
import { formatDateTime } from '../lib/format';
import { apiPath, openPage } from '../lib/paths';
import { isAdmin, type Session } from '../lib/session';
import { useSubmit } from '../lib/use-submit';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { LinkButton } from '../ui/link-button';
import styles from '../ui/ui.module.css';
import { isPresident } from './labels';
import type { Defense } from './types';

const CONFIRMATIONS = {
  holding: {
    title: 'La soutenance a eu lieu ?',
    body: 'Le président du jury pourra déposer le rapport. La soutenance ne pourra plus être modifiée ni déprogrammée.',
    confirm: 'Marquer comme tenue',
    done: 'Soutenance marquée comme tenue.',
    danger: false,
  },
  unscheduling: {
    title: 'Déprogrammer cette soutenance ?',
    body: 'La plage redevient libre, les pièces du dossier peuvent de nouveau être remplacées et les personnes convoquées sont prévenues.',
    confirm: 'Déprogrammer',
    done: '',
    danger: true,
  },
  archiving: {
    title: 'Archiver le dossier ?',
    body: 'Le dossier est clos : plus aucun rapport ne pourra être déposé. Cette action est définitive.',
    confirm: 'Archiver le dossier',
    done: 'Dossier archivé.',
    danger: false,
  },
};
/** Les clés sont aussi les routes `POST`, sauf la déprogrammation (`DELETE`). */
type Action = keyof typeof CONFIRMATIONS;

/** Ce que le rôle de la personne et l'état de la soutenance permettent de faire. */
export function DefenseActions({
  session,
  defense,
  onDone,
}: {
  session: Session;
  defense: Defense;
  /** La soutenance a changé : message à afficher. */
  onDone: (message: string) => void;
}) {
  const office = isAdmin(session);
  const scheduled = defense.status === 'scheduled';
  const mayHold = scheduled && (office || isPresident(defense, session.personId));
  const [openedAt] = useState(Date.now);
  const started = Date.parse(defense.slot.startsAt) <= openedAt;
  const [action, setAction] = useState<Action>();
  const confirmation = useSubmit();
  const reasonId = useId();
  const path = apiPath(`/defenses/${defense.id}`);
  const dialog = action && CONFIRMATIONS[action];

  const confirm = (chosen: Action) =>
    void confirmation.run(
      () =>
        chosen === 'unscheduling' ? apiSend('DELETE', path) : apiSend('POST', `${path}/${chosen}`),
      () => {
        if (chosen === 'unscheduling') return openPage('/soutenances');
        setAction(undefined);
        onDone(CONFIRMATIONS[chosen].done);
      },
    );

  return (
    <>
      <div className={styles.actions}>
        {mayHold && (
          <Button
            disabled={!started}
            aria-describedby={started ? undefined : reasonId}
            onClick={() => setAction('holding')}
          >
            Marquer comme tenue
          </Button>
        )}
        {office && scheduled && (
          <>
            <LinkButton to={`/soutenances/programmer/${defense.assignmentId}`} variant="secondary">
              Modifier
            </LinkButton>
            <Button variant="danger" onClick={() => setAction('unscheduling')}>
              Déprogrammer
            </Button>
          </>
        )}
        {office && defense.status === 'report_submitted' && (
          <Button onClick={() => setAction('archiving')}>Archiver le dossier</Button>
        )}
      </div>
      {mayHold && !started && (
        <p id={reasonId} className={styles.muted}>
          La tenue se constate à partir du {formatDateTime(defense.slot.startsAt)}.
        </p>
      )}
      {office && defense.status === 'held' && (
        <p className={styles.muted}>
          Le dossier s’archive après le dépôt du rapport par le président du jury.
        </p>
      )}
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
      </ConfirmDialog>
    </>
  );
}
