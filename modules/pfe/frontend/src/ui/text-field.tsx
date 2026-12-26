import {
  useId,
  type HTMLInputTypeAttribute,
  type InputHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { TextField as ShellTextField } from '@estin/shell-ui';

interface FieldProps {
  /** Libellé visible, obligatoire (pas de champ sans libellé). */
  label: string;
  name: string;
  /** Aide affichée sous le libellé (format attendu, exemple). */
  hint?: string;
  /** Message d'erreur du champ (`detail.fields` d'une erreur VALIDATION_FAILED). */
  error?: string;
  /**
   * Minimum de caractères attendu, affiché par le compteur sous le champ tant qu'il n'est pas
   * atteint. Indicatif : il ne bloque pas la saisie (un brouillon peut rester court).
   */
  countMin?: number;
}

/** Champ d'une ligne (`<input>`) : texte, nombre, date, fichier, case à cocher, bouton radio. */
export interface InputFieldProps
  extends FieldProps, Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'name'> {
  multiline?: false;
}

/** Texte de plusieurs lignes (`<textarea>`) : description, motif, message. */
export interface MultilineFieldProps
  extends FieldProps, Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id' | 'name'> {
  multiline: true;
}

export type TextFieldProps = InputFieldProps | MultilineFieldProps;

const CHOICE_TYPES = new Set<HTMLInputTypeAttribute>(['checkbox', 'radio']);
const COUNT = new Intl.NumberFormat('fr-FR');

/** « 182 caractères sur 2 000 au plus, 200 au moins » (le minimum tant qu'il n'est pas atteint). */
function countLabel(length: number, max: number | undefined, min: number | undefined): string {
  const typed = `${COUNT.format(length)} caractère${length > 1 ? 's' : ''}`;
  const limits = [
    max !== undefined && `sur ${COUNT.format(max)} au plus`,
    min !== undefined && length < min && `${COUNT.format(min)} au moins`,
  ].filter(Boolean);
  return limits.length > 0 ? `${typed} ${limits.join(', ')}` : typed;
}

/**
 * Champ de formulaire : `TextField` de la coque pour un champ d'une ligne. La coque n'a encore ni
 * zone de texte, ni case à cocher, ni compteur : ils sont rendus ici avec ses classes (`ds-field`),
 * même libellé, même aide, même erreur.
 */
export function TextField(props: TextFieldProps) {
  if (!props.multiline && !CHOICE_TYPES.has(props.type ?? 'text') && props.countMin === undefined) {
    const { multiline: _multiline, countMin: _countMin, ...input } = props;
    return <ShellTextField {...input} />;
  }
  return <ExtendedField {...props} />;
}

function ExtendedField(props: TextFieldProps) {
  const id = useId();
  const hintId = `${id}-aide`;
  const errorId = `${id}-erreur`;
  const countId = `${id}-compte`;
  const { label, hint, error, countMin, required, className } = props;
  const counted = countMin !== undefined;
  const choice = !props.multiline && CHOICE_TYPES.has(props.type ?? 'text');
  const control = {
    id,
    required,
    'aria-invalid': error ? true : undefined,
    'aria-describedby':
      [hint && hintId, error && errorId, counted && countId].filter(Boolean).join(' ') || undefined,
  };

  let input;
  if (props.multiline) {
    const {
      label: _label,
      hint: _hint,
      error: _error,
      countMin: _countMin,
      multiline: _multiline,
      className: _className,
      rows = 4,
      ...rest
    } = props;
    input = (
      <textarea
        {...rest}
        {...control}
        rows={rows}
        className="ds-field__input"
        style={{ resize: 'vertical' }}
      />
    );
  } else {
    const {
      label: _label,
      hint: _hint,
      error: _error,
      countMin: _countMin,
      multiline: _multiline,
      className: _className,
      type = 'text',
      ...rest
    } = props;
    input = (
      <input
        {...rest}
        {...control}
        type={type}
        {...(choice
          ? { style: { width: '1.25rem', height: '1.25rem', flexShrink: 0 } }
          : { className: 'ds-field__input' })}
      />
    );
  }

  const labelElement = (
    <label className="ds-field__label" htmlFor={id}>
      {label}
      {required && <span className="ds-field__required"> (obligatoire)</span>}
    </label>
  );

  return (
    <div className={['ds-field', className].filter(Boolean).join(' ')}>
      {choice ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--ds-space-2)' }}>
          {input}
          {labelElement}
        </div>
      ) : (
        labelElement
      )}
      {hint && (
        <span id={hintId} className="ds-field__hint">
          {hint}
        </span>
      )}
      {!choice && input}
      {counted && (
        <span id={countId} className="ds-field__hint">
          {countLabel(String(props.value ?? '').length, props.maxLength, countMin)}
        </span>
      )}
      {error && (
        <span id={errorId} className="ds-field__error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
