'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import type { Submission } from '../lib/use-submit';

/**
 * Formulaire envoyé à l'API : pas de validation du navigateur (les messages viennent de l'API), et
 * le premier champ refusé reçoit le focus.
 */
export function Form({
  submission,
  onSubmit,
  children,
}: {
  submission: Submission;
  onSubmit: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const { error } = submission;

  useEffect(() => {
    if (error) ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [error]);

  return (
    <form
      ref={ref}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      {children}
    </form>
  );
}
