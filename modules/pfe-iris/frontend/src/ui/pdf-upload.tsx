'use client';

import { useState, type FormEvent } from 'react';
import { Button } from '@estin/shell-ui';
import styles from './ui.module.css';

export interface PdfUploadProps {
  idPrefix: string;
  label: string;
  submitLabel?: string;
  maxMb?: number;
  disabled?: boolean;
  submitting?: boolean;
  error?: string | null;
  onUpload: (file: File) => void;
}

export function PdfUpload({
  idPrefix,
  label,
  submitLabel = 'Déposer le PDF',
  maxMb = 10,
  disabled = false,
  submitting = false,
  error,
  onUpload,
}: PdfUploadProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const inputId = `${idPrefix}-file`;
  const errorId = `${idPrefix}-error`;
  const displayError = localError ?? error;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!selectedFile) {
      setLocalError('Veuillez sélectionner un fichier PDF.');
      return;
    }
    if (selectedFile.size > maxMb * 1024 * 1024) {
      setLocalError(`Le fichier dépasse la taille maximale autorisée (${maxMb} Mo).`);
      return;
    }
    setLocalError(null);
    onUpload(selectedFile);
  };

  return (
    <form className={styles['actions']} onSubmit={handleSubmit} noValidate>
      <div className={`ds-field ${styles['fieldFull'] ?? ''}`} style={{ marginBottom: 0 }}>
        <label className="ds-field__label" htmlFor={inputId}>
          {label}
        </label>
        <span className="ds-field__hint">Format accepté : PDF ({maxMb} Mo maximum).</span>
        <input
          id={inputId}
          type="file"
          accept=".pdf,application/pdf"
          disabled={disabled || submitting}
          aria-invalid={displayError ? true : undefined}
          aria-describedby={displayError ? errorId : undefined}
          className="ds-field__input"
          onChange={(e) => {
            const file = e.target.files?.[0] ?? null;
            setSelectedFile(file);
            if (localError) setLocalError(null);
          }}
        />
        {displayError && (
          <span className="ds-field__error" id={errorId} role="alert">
            {displayError}
          </span>
        )}
      </div>
      <Button type="submit" loading={submitting} disabled={disabled || !selectedFile}>
        {submitLabel}
      </Button>
    </form>
  );
}
