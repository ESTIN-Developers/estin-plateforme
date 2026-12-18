import { describe, expect, it } from 'vitest';
import { REQUESTED_PATH_HEADER, loginPath } from './requested-path';

describe('retour à la page demandée après la connexion (N-10)', () => {
  it('garde le chemin et la requête de la page demandée', () => {
    expect(loginPath('/pfe/administration/affectations?etat=unassigned')).toBe(
      '/connexion?returnTo=%2Fpfe%2Fadministration%2Faffectations%3Fetat%3Dunassigned',
    );
  });

  it('page inconnue, hors du module ou d’une autre origine : l’accueil du module', () => {
    for (const requested of [
      null,
      undefined,
      '',
      '/autre',
      '//site.example/pfe',
      'https://x/pfe',
    ]) {
      expect(loginPath(requested)).toBe('/connexion?returnTo=%2Fpfe');
    }
  });

  it('en-tête de requête posé par le proxy', () => {
    expect(REQUESTED_PATH_HEADER).toBe('x-pfe-requested-path');
  });
});
