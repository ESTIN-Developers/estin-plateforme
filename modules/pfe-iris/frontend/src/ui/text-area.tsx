import type { TextareaHTMLAttributes } from 'react';
import styles from './ui.module.css';

export interface TextAreaFieldProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  name: string;
  hint?: string;
  error?: string;
  required?: boolean;
}

export function TextAreaField({
  label,
  name,
  hint,
  error,
  required,
  id,
  className,
  rows = 4,
  ...rest
}: TextAreaFieldProps) {
  const fieldId = id ?? `field-${name}`;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={`ds-field ${styles['fieldFull'] ?? ''} ${className ?? ''}`}>
      <label className="ds-field__label" htmlFor={fieldId}>
        {label}
        {required && <span className="ds-field__required"> (obligatoire)</span>}
      </label>
      {hint && (
        <span className="ds-field__hint" id={hintId}>
          {hint}
        </span>
      )}
      <textarea
        {...rest}
        id={fieldId}
        name={name}
        rows={rows}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={styles['textarea']}
      />
      {error && (
        <span className="ds-field__error" id={errorId} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
