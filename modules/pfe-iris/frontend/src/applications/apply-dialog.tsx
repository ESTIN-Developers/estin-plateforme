'use client';

import { useState, type FormEvent } from 'react';
import { Alert, Button } from '@estin/shell-ui';
import type { FieldErrors } from '../lib/api-errors';
import { TextAreaField } from '../ui/text-area';
import styles from '../ui/ui.module.css';

export interface ApplyDialogProps {
  open: boolean;
  subjectTitle: string;
  submitting?: boolean;
  error?: string | null;
  fieldErrors?: FieldErrors;
  onSubmit: (motivation: string) => void;
  onCancel: () => void;
}

export function ApplyDialog({
  open,
  subjectTitle,
  submitting = false,
  error,
  fieldErrors = {},
  onSubmit,
  onCancel,
}: ApplyDialogProps) {
  const [motivation, setMotivation] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = motivation.trim();
    if (trimmed.length < 10) {
      setLocalError('La motivation doit contenir au moins 10 caractères.');
      return;
    }
    if (trimmed.length > 1000) {
      setLocalError('La motivation ne peut pas dépasser 1000 caractères.');
      return;
    }
    setLocalError(null);
    onSubmit(trimmed);
  };

  return (
    <div className={styles['dialogBackdrop']} role="presentation">
      <form
        className={styles['dialog']}
        role="dialog"
        aria-modal="true"
        aria-label={`Candidater à ${subjectTitle}`}
        onSubmit={handleSubmit}
        noValidate
      >
        <h2 className={styles['dialogTitle']}>Candidater à ce sujet</h2>
        <p className={styles['cardMeta']}>{subjectTitle}</p>

        {error && (
          <Alert tone="error" title="Candidature impossible">
            {error}
          </Alert>
        )}

        <TextAreaField
          label="Message de motivation"
          name="motivation"
          required
          rows={4}
          value={motivation}
          onChange={(e) => {
            setMotivation(e.target.value);
            if (localError) setLocalError(null);
          }}
          error={localError ?? fieldErrors['motivation']}
          hint="Entre 10 et 1000 caractères. Ce message sera transmis à l'encadrant."
        />

        <div className={styles['actions']}>
          <Button type="submit" loading={submitting}>
            Confirmer ma candidature
          </Button>
          <Button type="button" variant="secondary" disabled={submitting} onClick={onCancel}>
            Annuler
          </Button>
        </div>
      </form>
    </div>
  );
}
