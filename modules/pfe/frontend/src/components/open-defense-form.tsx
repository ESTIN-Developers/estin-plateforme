'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Button, TextField } from '../ui';
import { navigateTo } from '../navigation';
import { firstInvalid } from '../submit-focus';

/** Cote d'une soutenance (`DefenseRef` du contrat : 20 caractères au plus). */
const DEFENSE_REF_MAX_LENGTH = 20;

/**
 * Accès à une soutenance par sa cote, notamment d'une campagne précédente (R37/R38) : les listes de
 * l'API ne montrent que la campagne en cours. `pathOf` donne la page de la soutenance du rôle.
 */
export function OpenDefenseForm({
  pathOf,
  children,
}: {
  pathOf: (ref: string) => string;
  /** Explication sous le titre : où trouver la cote. */
  children: ReactNode;
}) {
  const [ref, setRef] = useState('');
  const [error, setError] = useState<string | undefined>();
  // Cote refusée : focus sur le champ, à chaque envoi (N-2).
  const [refusals, setRefusals] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (refusals > 0) firstInvalid(form.current)?.focus();
  }, [refusals]);

  const refuse = (message: string) => {
    setError(message);
    setRefusals((count) => count + 1);
  };

  const open = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = ref.trim();
    if (!value) {
      refuse('Saisissez la cote de la soutenance, par exemple S-0412.');
      return;
    }
    if (value.length > DEFENSE_REF_MAX_LENGTH) {
      refuse(`La cote fait ${DEFENSE_REF_MAX_LENGTH} caractères au maximum.`);
      return;
    }
    setError(undefined);
    navigateTo(pathOf(value));
  };

  return (
    <section>
      <h2>Ouvrir une soutenance par sa cote</h2>
      <p>{children}</p>
      <form ref={form} aria-label="Ouvrir une soutenance par sa cote" noValidate onSubmit={open}>
        <TextField
          label="Cote de la soutenance"
          name="ref"
          hint="Par exemple S-0412."
          value={ref}
          onChange={(event) => setRef(event.target.value)}
          error={error}
        />
        <Button type="submit" variant="secondary">
          Ouvrir la soutenance
        </Button>
      </form>
    </section>
  );
}
