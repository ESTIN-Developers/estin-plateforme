import { ApiClientError } from './ui';
import { describe, expect, it } from 'vitest';
import { UNEXPECTED_ERROR, formErrors } from './errors';

const invalid = (...fields: { path: string; message: string }[]) =>
  new ApiClientError(422, {
    code: 'VALIDATION_FAILED',
    message: 'La requête contient des champs invalides.',
    detail: { fields: fields.map((field) => ({ ...field, rule: 'FORMAT' })) },
  });

describe('répartition des erreurs entre champs et alerte', () => {
  it('place sous le champ une erreur du corps ou d’un paramètre de requête (`query.<nom>`)', () => {
    const errors = formErrors(
      invalid(
        { path: 'message', message: 'Message trop long.' },
        { path: 'query.q', message: 'Recherche trop longue.' },
      ),
      ['message', 'q'],
    );
    expect(errors).toEqual({
      message: null,
      details: [],
      fields: { message: 'Message trop long.', q: 'Recherche trop longue.' },
    });
  });

  it('accepte une correspondance chemin de l’API → champ du formulaire', () => {
    const errors = formErrors(
      invalid({ path: 'query.teacherId', message: 'Identifiant d’enseignant invalide.' }),
      { 'query.teacherId': 'supervisor' },
    );
    expect(errors.fields).toEqual({ supervisor: 'Identifiant d’enseignant invalide.' });
    expect(errors.message).toBeNull();
  });

  it('liste dans l’alerte les champs sans équivalent dans le formulaire', () => {
    const errors = formErrors(
      invalid(
        { path: 'query.q', message: 'Recherche trop longue.' },
        { path: 'query.page', message: 'Le numéro de page doit être un entier positif.' },
      ),
      ['q'],
    );
    expect(errors).toEqual({
      message: 'La requête contient des champs invalides.',
      details: ['Le numéro de page doit être un entier positif.'],
      fields: { q: 'Recherche trop longue.' },
    });
  });

  it('met toute autre erreur dans l’alerte, avec le message de l’API', () => {
    const conflict = new ApiClientError(409, {
      code: 'PFE_CAMPAIGN_CLOSED',
      message: 'Les candidatures sont closes.',
      detail: null,
    });
    expect(formErrors(conflict, ['message'])).toEqual({
      message: 'Les candidatures sont closes.',
      details: [],
      fields: {},
    });
    expect(formErrors(new Error('boum'), []).message).toBe(UNEXPECTED_ERROR);
  });
});
