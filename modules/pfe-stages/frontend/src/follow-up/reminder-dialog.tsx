'use client';

import { apiSend } from '@estin/shell-ui';
import { countOf } from '../lib/format';
import { apiPath } from '../lib/paths';
import { useSubmit } from '../lib/use-submit';
import { ConfirmDialog } from '../ui/confirm-dialog';
import type { ReminderRun } from './types';

/** `all` : tous les dossiers incomplets de l'année ; sinon un seul. */
export type ReminderTarget = 'all' | { fileId: string; student: string };

function outcome({ files, sent, skipped }: ReminderRun) {
  if (files === 0) return 'Aucun dossier incomplet à relancer : aucun rappel envoyé.';
  const delivered =
    sent === 0 ? 'Aucun rappel envoyé.' : `${countOf(sent, 'rappel envoyé', 'rappels envoyés')}.`;
  if (skipped === 0) return delivered;
  const already = countOf(skipped, 'personne déjà relancée', 'personnes déjà relancées');
  return `${delivered} ${already} il y a moins de 24 heures.`;
}

export function ReminderDialog({
  target,
  onClose,
  onDone,
}: {
  target: ReminderTarget | undefined;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const sending = useSubmit();
  const send = (wanted: ReminderTarget) =>
    void sending.run(
      () =>
        apiSend<ReminderRun>(
          'POST',
          apiPath('/reminders'),
          wanted === 'all' ? {} : { fileIds: [wanted.fileId] },
        ),
      (run) => {
        onClose();
        onDone(outcome(run));
      },
    );

  return (
    <ConfirmDialog
      open={target !== undefined}
      title={target === 'all' ? 'Relancer les dossiers incomplets ?' : 'Relancer ce dossier ?'}
      confirmLabel="Envoyer les rappels"
      submission={sending}
      onConfirm={() => target && send(target)}
      onClose={onClose}
    >
      <p>
        {target === 'all'
          ? 'Tous les dossiers incomplets de l’année sont concernés, toutes spécialités confondues.'
          : target && `Dossier de ${target.student}.`}
      </p>
      <p>
        L’étudiant reçoit un avis s’il manque le mémoire ou le rapport de plagiat, l’encadrant s’il
        manque l’autorisation de soutenance. Une personne relancée pour un dossier depuis moins de
        24 heures ne l’est pas à nouveau. Un avis envoyé ne peut pas être retiré.
      </p>
    </ConfirmDialog>
  );
}
