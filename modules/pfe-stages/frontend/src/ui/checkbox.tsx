import { useId, type InputHTMLAttributes } from 'react';
import styles from './ui.module.css';
import type { FieldProps } from './field';

export type CheckboxProps = Pick<FieldProps, 'label' | 'name'> &
  Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className' | 'name'>;

export function Checkbox({ label, ...rest }: CheckboxProps) {
  return (
    <label className={styles.choice}>
      <input {...rest} type="checkbox" />
      {label}
    </label>
  );
}

export interface CheckboxGroupProps extends FieldProps {
  options: readonly { value: string; label: string }[];
  value: readonly string[];
  onChange: (value: string[]) => void;
}

/** Plusieurs choix d'une même liste ; la valeur garde l'ordre des options. */
export function CheckboxGroup({
  label,
  name,
  hint,
  error,
  required,
  options,
  value,
  onChange,
}: CheckboxGroupProps) {
  const id = useId();
  const hintId = `${id}-aide`;
  const errorId = `${id}-erreur`;
  return (
    <fieldset
      className={styles.choices}
      aria-describedby={[hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined}
    >
      <legend>
        {label}
        {required && <span className="ds-field__required"> (obligatoire)</span>}
      </legend>
      {hint && (
        <span id={hintId} className="ds-field__hint">
          {hint}
        </span>
      )}
      {options.map((option) => (
        <Checkbox
          key={option.value}
          label={option.label}
          name={name}
          value={option.value}
          checked={value.includes(option.value)}
          aria-invalid={error ? true : undefined}
          onChange={(event) =>
            onChange(
              options
                .map((other) => other.value)
                .filter((other) =>
                  other === option.value ? event.target.checked : value.includes(other),
                ),
            )
          }
        />
      ))}
      {error && (
        <span id={errorId} className="ds-field__error" role="alert">
          {error}
        </span>
      )}
    </fieldset>
  );
}
