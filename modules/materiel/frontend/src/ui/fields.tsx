import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { m } from '../i18n';
import css from './ui.module.css';

interface FieldProps {
  label: string;
  name: string;
  hint?: string | undefined;
  error?: string | undefined;
}

interface Wiring {
  id: string;
  'aria-invalid': true | undefined;
  'aria-describedby': string | undefined;
}

/** Même balisage et mêmes classes que `TextField` de la coque, pour les champs qu'elle n'a pas. */
function Field({
  label,
  hint,
  error,
  required,
  children,
  extra,
}: Omit<FieldProps, 'name'> & {
  required: boolean | undefined;
  children: (wiring: Wiring) => ReactNode;
  extra?: ReactNode;
}) {
  const id = useId();
  const described = [hint && `${id}-aide`, error && `${id}-erreur`].filter(Boolean).join(' ');
  return (
    <div className="ds-field">
      <label className="ds-field__label" htmlFor={id}>
        {label}
        {required && <span className="ds-field__required"> {m.common.required}</span>}
      </label>
      {hint && (
        <span id={`${id}-aide`} className="ds-field__hint">
          {hint}
        </span>
      )}
      {children({
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': described || undefined,
      })}
      {error && (
        <span id={`${id}-erreur`} className="ds-field__error" role="alert">
          {error}
        </span>
      )}
      {extra}
    </div>
  );
}

export interface Option {
  value: string;
  label: string;
}

/** Liste déroulante native. `placeholder` : première option, valeur vide. */
export function Select({
  label,
  hint,
  error,
  required,
  options,
  placeholder,
  extra,
  ...rest
}: FieldProps &
  Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id' | 'name'> & {
    options: readonly Option[];
    placeholder?: string | undefined;
    extra?: ReactNode;
  }) {
  return (
    <Field label={label} hint={hint} error={error} required={required} extra={extra}>
      {(wiring) => (
        <select {...rest} {...wiring} required={required} className="ds-field__input">
          {placeholder !== undefined && <option value="">{placeholder}</option>}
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

export function TextArea({
  label,
  hint,
  error,
  required,
  ...rest
}: FieldProps & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id' | 'name'>) {
  return (
    <Field label={label} hint={hint} error={error} required={required}>
      {(wiring) => (
        <textarea
          {...rest}
          {...wiring}
          required={required}
          className={`ds-field__input ${css.textarea}`}
        />
      )}
    </Field>
  );
}

export function Checkbox({
  label,
  ...rest
}: { label: string } & Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  return (
    <label className={css.checkbox}>
      <input {...rest} type="checkbox" />
      {label}
    </label>
  );
}
