'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Alert, Button } from '@estin/shell-ui';
import type { Submission } from '../lib/use-submit';
import { Form } from './form';
import styles from './ui.module.css';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  confirmLabel: string;
  /** Quand « Annuler » prêterait à confusion avec l'action confirmée. */
  cancelLabel?: string;
  /** Action destructrice : suppression, refus. */
  danger?: boolean;
  /** `useSubmit()` de l'action confirmée : attente, erreur et champs en erreur. */
  submission: Submission;
  onConfirm: () => void;
  onClose: () => void;
  /** Conséquence de l'action et champs demandés ; recréés à chaque ouverture. */
  children?: ReactNode;
}

/** `<dialog>` natif : focus retenu dans la fenêtre, Échap pour fermer, focus rendu ensuite. */
export function ConfirmDialog({
  open,
  title,
  confirmLabel,
  cancelLabel = 'Annuler',
  danger = false,
  submission,
  onConfirm,
  onClose,
  children,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  const close = () => {
    submission.reset();
    onClose();
  };

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby={titleId}
      onClose={close}
      // Pas d'Échap pendant l'envoi : l'échec éventuel doit rester visible.
      onCancel={(event) => {
        if (submission.pending) event.preventDefault();
      }}
    >
      {open && (
        <Form submission={submission} onSubmit={onConfirm}>
          <h2 id={titleId}>{title}</h2>
          {children}
          {submission.error && <Alert tone="error">{submission.error.message}</Alert>}
          <div className={styles.actions}>
            <Button
              type="submit"
              variant={danger ? 'danger' : 'primary'}
              loading={submission.pending}
            >
              {confirmLabel}
            </Button>
            <Button variant="ghost" onClick={close} disabled={submission.pending}>
              {cancelLabel}
            </Button>
          </div>
        </Form>
      )}
    </dialog>
  );
}
