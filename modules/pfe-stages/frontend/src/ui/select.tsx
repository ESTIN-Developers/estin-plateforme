import type { SelectHTMLAttributes } from 'react';
import { Field, type FieldProps } from './field';

export type SelectProps = FieldProps &
  Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id' | 'className' | keyof FieldProps> & {
    options: readonly { value: string; label: string }[];
  };

export function Select({ label, name, hint, error, required, options, ...rest }: SelectProps) {
  return (
    <Field label={label} name={name} hint={hint} error={error} required={required}>
      {(control) => (
        <select {...rest} {...control}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
