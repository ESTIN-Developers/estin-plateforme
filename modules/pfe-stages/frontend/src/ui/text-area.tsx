import type { TextareaHTMLAttributes } from 'react';
import { Field, type FieldProps } from './field';
import styles from './ui.module.css';

export type TextAreaProps = FieldProps &
  Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id' | 'className' | keyof FieldProps>;

export function TextArea({ label, name, hint, error, required, rows = 4, ...rest }: TextAreaProps) {
  return (
    <Field label={label} name={name} hint={hint} error={error} required={required}>
      {(control) => (
        <textarea
          {...rest}
          {...control}
          className={`${control.className} ${styles.textarea}`}
          rows={rows}
        />
      )}
    </Field>
  );
}
