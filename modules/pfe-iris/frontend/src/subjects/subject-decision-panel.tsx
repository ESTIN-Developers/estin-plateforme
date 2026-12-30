'use client';

import { useState } from 'react';
import { Alert, Button } from '@estin/shell-ui';
import type { FieldErrors } from '../lib/api-errors';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { TextAreaField } from '../ui/text-area';
import styles from '../ui/ui.module.css';
import { canAdminClose, canAdminDecide, canAdminReview } from './labels';
import type { SubjectStatus } from './types';

export type AdminAction = 'review' | 'validated' | 'to_revise' | 'rejected' | 'closed';

export interface SubjectDecisionPanelProps {
  status: SubjectStatus;
  submitting?: boolean;
  error?: string | null;
  fieldErrors?: FieldErrors;
  onAction: (action: AdminAction, comment: string | null) => void;
}

const ACTION_TITLES: Record<AdminAction, string> = {
  review: "Passer en cours d'examen",
  validated: 'Confirmer la validation du sujet',
  to_revise: 'Demander des modifications',
  rejected: 'Confirmer le refus du sujet',
  closed: 'Confirmer la clôture du sujet',
};

const ACTION_LABELS: Record<AdminAction, string> = {
  review: "Passer en cours d'examen",
  validated: 'Valider',
  to_revise: 'Demander des modifications',
  rejected: 'Refuser',
  closed: 'Clôturer',
};

export function SubjectDecisionPanel({
  status,
  submitting = false,
  error,
  fieldErrors = {},
  onAction,
}: SubjectDecisionPanelProps) {
  const [comment, setComment] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<AdminAction | null>(null);

  const reviewable = canAdminReview(status);
  const decidable = canAdminDecide(status);
  const closable = canAdminClose(status);

  if (!reviewable && !decidable && !closable) {
    return (
      <section className={styles['section']}>
        <h2 className={styles['sectionTitle']}>Décision administrative</h2>
        <p className={styles['cardMeta']}>
          Aucune action administrative disponible pour ce statut.
        </p>
      </section>
    );
  }

  const requestAction = (action: AdminAction) => {
    setLocalError(null);
    if ((action === 'to_revise' || action === 'rejected') && comment.trim().length === 0) {
      setLocalError(
        action === 'rejected'
          ? 'Un motif est obligatoire pour refuser un sujet.'
          : 'Des observations sont obligatoires pour demander des modifications.',
      );
      return;
    }
    setPendingAction(action);
  };

  const confirm = () => {
    if (!pendingAction) return;
    const trimmed = comment.trim();
    onAction(pendingAction, trimmed.length > 0 ? trimmed : null);
    setPendingAction(null);
  };

  const commentError = localError ?? fieldErrors['comment'];

  return (
    <section className={styles['section']}>
      <h2 className={styles['sectionTitle']}>Décision administrative</h2>

      {error && (
        <Alert tone="error" title="Action impossible">
          {error}
        </Alert>
      )}

      {(decidable || closable) && (
        <TextAreaField
          label={decidable ? 'Motif / observations' : 'Commentaire de clôture (facultatif)'}
          name="comment"
          rows={3}
          value={comment}
          onChange={(e) => {
            setComment(e.target.value);
            if (localError) setLocalError(null);
          }}
          error={commentError}
          hint={
            decidable
              ? 'Obligatoire pour un refus ou une demande de modifications ; facultatif pour une validation.'
              : 'Facultatif.'
          }
        />
      )}

      <div className={styles['actions']}>
        {reviewable && (
          <Button variant="secondary" disabled={submitting} onClick={() => requestAction('review')}>
            Passer en cours d&apos;examen
          </Button>
        )}
        {decidable && (
          <>
            <Button disabled={submitting} onClick={() => requestAction('validated')}>
              Valider
            </Button>
            <Button
              variant="secondary"
              disabled={submitting}
              onClick={() => requestAction('to_revise')}
            >
              Demander des modifications
            </Button>
            <Button
              variant="danger"
              disabled={submitting}
              onClick={() => requestAction('rejected')}
            >
              Refuser
            </Button>
          </>
        )}
        {closable && (
          <Button variant="secondary" disabled={submitting} onClick={() => requestAction('closed')}>
            Clôturer le sujet
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={pendingAction !== null}
        title={pendingAction ? ACTION_TITLES[pendingAction] : ''}
        confirmLabel={pendingAction ? ACTION_LABELS[pendingAction] : 'Confirmer'}
        confirmVariant={pendingAction === 'rejected' ? 'danger' : 'primary'}
        loading={submitting}
        onConfirm={confirm}
        onCancel={() => setPendingAction(null)}
      >
        <p>
          {pendingAction === 'validated' && 'Le sujet sera publié dans le catalogue des étudiants.'}
          {pendingAction === 'to_revise' &&
            "Le sujet repassera au statut « à modifier » et l'enseignant verra vos observations."}
          {pendingAction === 'rejected' &&
            'Le sujet sera définitivement refusé et ne sera pas publié auprès des étudiants.'}
          {pendingAction === 'review' && "Le sujet passera au statut « en cours d'examen »."}
          {pendingAction === 'closed' &&
            'Le sujet sera clôturé et retiré du catalogue des étudiants.'}
        </p>
        {comment.trim() && <p className={styles['cardMeta']}>Commentaire : « {comment.trim()} »</p>}
      </ConfirmDialog>
    </section>
  );
}
