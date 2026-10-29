import { useId, type InputHTMLAttributes } from 'react';
import { cx } from '../cx';

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  /** Libellé visible, obligatoire (pas de champ sans libellé). */
  label: string;
  name: string;
  /** Aide affichée sous le libellé (format attendu, exemple). */
  hint?: string;
  /**
   * Message d'erreur affiché sous le champ. Pour une erreur d'API VALIDATION_FAILED,
   * passer le `message` de l'entrée de `detail.fields` dont le `path` correspond au champ.
   */
  error?: string;
}

export function TextField({
  label,
  hint,
  error,
  required,
  className,
  type = 'text',
  ...rest
}: TextFieldProps) {
  const id = useId();
  const hintId = `${id}-aide`;
  const errorId = `${id}-erreur`;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={cx('ds-field', className)}>
      <label className="ds-field__label" htmlFor={id}>
        {label}
        {required && <span className="ds-field__required"> (obligatoire)</span>}
      </label>
      {hint && (
        <span id={hintId} className="ds-field__hint">
          {hint}
        </span>
      )}
      <input
        {...rest}
        id={id}
        type={type}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className="ds-field__input"
      />
      {error && (
        <span id={errorId} className="ds-field__error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
