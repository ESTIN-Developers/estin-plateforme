import { useId, type ReactNode } from 'react';

/** Props communes aux champs, comme celles de `TextField`. */
export interface FieldProps {
  label: string;
  name: string;
  hint?: string | undefined;
  error?: string | undefined;
  required?: boolean | undefined;
}

interface ControlProps {
  id: string;
  name: string;
  required: boolean | undefined;
  'aria-invalid': true | undefined;
  'aria-describedby': string | undefined;
  className: string;
}

/** Libellé, aide et erreur autour d'un contrôle que `TextField` ne couvre pas. */
export function Field({
  label,
  name,
  hint,
  error,
  required,
  children,
}: FieldProps & { children: (control: ControlProps) => ReactNode }) {
  const id = useId();
  const hintId = `${id}-aide`;
  const errorId = `${id}-erreur`;
  return (
    <div className="ds-field">
      <label className="ds-field__label" htmlFor={id}>
        {label}
        {required && <span className="ds-field__required"> (obligatoire)</span>}
      </label>
      {hint && (
        <span id={hintId} className="ds-field__hint">
          {hint}
        </span>
      )}
      {children({
        id,
        name,
        required,
        'aria-invalid': error ? true : undefined,
        'aria-describedby':
          [hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined,
        className: 'ds-field__input',
      })}
      {error && (
        <span id={errorId} className="ds-field__error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
