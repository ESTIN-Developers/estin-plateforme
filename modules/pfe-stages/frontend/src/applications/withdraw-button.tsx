'use client';

import { useState } from 'react';
import { Button, apiSend } from '@estin/shell-ui';
import { apiPath } from '../lib/paths';
import { useSubmit } from '../lib/use-submit';
import { ConfirmDialog } from '../ui/confirm-dialog';
import type { Application } from './types';

export function WithdrawButton({
  application,
  onDone,
}: {
  application: Application;
  /** La candidature est retirée : message à afficher. */
  onDone: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const withdrawal = useSubmit();

  const withdraw = () =>
    void withdrawal.run(
      () => apiSend('POST', apiPath(`/applications/${application.id}/withdrawal`)),
      () => {
        setOpen(false);
        onDone('Candidature retirée.');
      },
    );

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        aria-label={`Retirer la candidature à « ${application.subjectTitle} »`}
        onClick={() => setOpen(true)}
      >
        Retirer
      </Button>
      <ConfirmDialog
        open={open}
        title="Retirer cette candidature ?"
        confirmLabel="Retirer la candidature"
        cancelLabel="Garder"
        danger
        submission={withdrawal}
        onConfirm={withdraw}
        onClose={() => setOpen(false)}
      >
        <p>
          L’encadrant ne pourra plus l’accepter et vous ne pourrez pas candidater de nouveau à ce
          sujet.
        </p>
      </ConfirmDialog>
    </>
  );
}
