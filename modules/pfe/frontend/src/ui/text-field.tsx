import {
  useId,
  type HTMLInputTypeAttribute,
  type InputHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { cx } from './cx';
import { keepRefs } from './ref';

interface FieldProps {
  /** Libellé visible, obligatoire (pas de champ sans libellé). */
  label: string;
  name: string;
  /** Aide affichée sous le libellé (format attendu, exemple). */
  hint?: string;
  /**
   * Message d'erreur affiché au-dessus du champ. Pour une erreur d'API VALIDATION_FAILED,
   * passer le `message` de l'entrée de `detail.fields` dont le `path` correspond au champ.
   */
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

/** Cases à cocher et boutons radio : la case avant son libellé (`check`). */
const CHOICE_TYPES = new Set<HTMLInputTypeAttribute>(['checkbox', 'radio']);
/** Champs courts : largeur réduite (`w-sm`), comme dans l'ancienne application. */
const SHORT_TYPES = new Set<HTMLInputTypeAttribute>(['date', 'time', 'number']);

const COUNT = new Intl.NumberFormat('fr-FR');

function inputClass(type: HTMLInputTypeAttribute): string | undefined {
  if (CHOICE_TYPES.has(type)) return undefined;
  if (type === 'file') return 'file-input';
  return cx('input', SHORT_TYPES.has(type) && 'w-sm');
}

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
 * Champ de formulaire au design d'origine (`field`) : libellé, aide, erreur, puis le contrôle ;
 * l'aide, l'erreur et le compteur sont reliés au contrôle (`aria-describedby`). Une case à cocher
 * ou un bouton radio s'affiche devant son libellé (`check`). `multiline` : une zone de texte de
 * plusieurs lignes (`rows`, quatre par défaut), redimensionnable en hauteur. Avec `countMin`, le
 * nombre de caractères saisis s'affiche sous le champ (avec `maxLength` et le minimum).
 */
export function TextField(props: TextFieldProps) {
  const id = useId();
  const hintId = `${id}-aide`;
  const errorId = `${id}-erreur`;
  const countId = `${id}-compte`;
  const { label, hint, error, countMin, required, className } = props;
  const counted = countMin !== undefined;
  const describedBy =
    [hint && hintId, error && errorId, counted && countId].filter(Boolean).join(' ') || undefined;
  const choice = !props.multiline && CHOICE_TYPES.has(props.type ?? 'text');

  const control = {
    id,
    required,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy,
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
    input = <textarea {...rest} {...control} rows={rows} className="input textarea" />;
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
    input = <input {...rest} {...control} type={type} className={inputClass(type)} />;
  }

  const labelElement = (
    <label htmlFor={id}>
      {label}
      {required && <span className="req"> (obligatoire)</span>}
    </label>
  );

  return (
    <div className={cx('field', choice && 'field-choice', error && 'has-error', className)}>
      {!choice && labelElement}
      {hint && (
        <span id={hintId} className="hint">
          {keepRefs(hint)}
        </span>
      )}
      {error && (
        <span id={errorId} className="err-msg" role="alert">
          {keepRefs(error)}
        </span>
      )}
      {choice ? (
        <div className="check">
          {input}
          {labelElement}
        </div>
      ) : (
        input
      )}
      {counted && (
        <span id={countId} className="hint count">
          {countLabel(String(props.value ?? '').length, props.maxLength, countMin)}
        </span>
      )}
    </div>
  );
}
