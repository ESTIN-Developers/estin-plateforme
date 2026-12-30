import { useEffect, useRef, type FormEvent, type ReactNode } from 'react';
import { Alert, Button } from '@estin/shell-ui';
import type { Submission } from '../hooks';
import css from './ui.module.css';

export type Tone = 'success' | 'info' | 'warning' | 'danger' | 'neutral';

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`${css.badge} ${css[tone]}`}>{children}</span>;
}

/** Lien au style d'un bouton : pour aller à une page, pas pour agir. */
export function LinkButton({
  href,
  variant = 'secondary',
  size,
  children,
}: {
  href: string;
  variant?: 'primary' | 'secondary';
  size?: 'sm';
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      className={`ds-button ds-button--${variant} ${size ? 'ds-button--sm' : ''} ${css.linkButton}`}
    >
      {children}
    </a>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={css.section}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/**
 * Formulaire relié à `useSubmission` : message d'erreur général, bouton occupé, pas de double envoi.
 * Après un refus, le focus va au premier champ fautif.
 */
export function Form({
  submission,
  onSubmit,
  submitLabel,
  children,
  secondary,
  grid = false,
}: {
  submission: Submission;
  onSubmit: () => void;
  submitLabel: string;
  children: ReactNode;
  secondary?: ReactNode;
  grid?: boolean;
}) {
  const form = useRef<HTMLFormElement>(null);
  const { fields } = submission;
  useEffect(() => {
    if (Object.keys(fields).length === 0) return;
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [fields]);
  return (
    <form
      ref={form}
      noValidate
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        if (!submission.busy) onSubmit();
      }}
    >
      {submission.message && <Alert tone="error">{submission.message}</Alert>}
      <div className={grid ? css.formGrid : undefined}>{children}</div>
      <div className={css.actions}>
        <Button type="submit" loading={submission.busy}>
          {submitLabel}
        </Button>
        {secondary}
      </div>
    </form>
  );
}

export { css };
