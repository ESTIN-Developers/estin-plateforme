import type { ComponentProps } from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { apiError, findAlert, validationError } from '../testing/fixtures';
import { FormErrorAlert, LoadErrorAlert } from './error-alert';

describe('alerte d’erreur de chargement', () => {
  it('affiche le message de l’API', async () => {
    render(
      <LoadErrorAlert
        error={apiError(503, 'SERVICE_UNAVAILABLE', 'Service indisponible.')}
        title="Sujets indisponibles"
      />,
    );
    const alert = await findAlert('error', 'Service indisponible.');
    expect(alert.textContent).toContain('Sujets indisponibles');
  });

  it('liste chaque message de detail.fields d’une VALIDATION_FAILED', async () => {
    render(
      <LoadErrorAlert
        error={validationError([
          { path: 'query.q', message: 'La recherche fait 100 caractères au maximum.' },
          { path: 'query.page', message: 'La page commence à 1.' },
        ])}
        title="Catalogue indisponible"
      />,
    );
    const alert = await findAlert('error', 'La requête contient des champs invalides.');
    expect(alert.textContent).toContain('La recherche fait 100 caractères au maximum.');
    expect(alert.textContent).toContain('La page commence à 1.');
  });

  it('ne masque jamais un message, même si un ancien appel passe des champs (R42)', () => {
    // `formFields` est retiré : une page qui affiche des erreurs sous ses champs utilise
    // `formErrors(state.error, CHAMPS)` et `FormErrorAlert`.
    const props = {
      error: validationError([{ path: 'query.q', message: 'Recherche trop longue.' }]),
      title: 'Catalogue indisponible',
      formFields: ['q'],
    } as ComponentProps<typeof LoadErrorAlert>;
    render(<LoadErrorAlert {...props} />);
    expect(screen.getByText('Recherche trop longue.')).toBeTruthy();
  });
});

describe('cotes d’un seul tenant dans les messages de l’API (M-1)', () => {
  const unbroken = (container: HTMLElement) =>
    [...container.querySelectorAll('.nobr')].map((element) => element.textContent);

  it('message, détails et récapitulatif des champs', () => {
    const { container } = render(
      <FormErrorAlert
        errors={{
          message: "L'étudiant a déjà une soutenance programmée (S-0001).",
          details: ["L'enseignant ens-0010 siège déjà au jury de la soutenance S-0002."],
          fields: { subjectRef: 'Le sujet PFE-2027-099 n’existe pas.' },
        }}
        fieldLabels={{ subjectRef: 'Sujet' }}
      />,
    );
    expect(unbroken(container)).toEqual(['S-0001', 'ens-0010', 'S-0002', 'PFE-2027-099']);
    expect(container.textContent).toContain(
      "L'étudiant a déjà une soutenance programmée (S-0001).",
    );
    expect(container.textContent).toContain('Sujet : Le sujet PFE-2027-099 n’existe pas.');
  });

  it('erreur de chargement : message et champs de la requête', () => {
    const { container } = render(
      <LoadErrorAlert
        error={validationError([{ path: 'query.q', message: 'Cote PFE-2027-001 introuvable.' }])}
        title="Catalogue indisponible"
      />,
    );
    expect(unbroken(container)).toEqual(['PFE-2027-001']);
  });
});
