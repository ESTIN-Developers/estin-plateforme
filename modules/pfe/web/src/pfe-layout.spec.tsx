import { afterEach, describe, expect, it, vi } from 'vitest';

const requestHeaders = vi.hoisted(() => ({ current: new Headers() }));
vi.mock('next/headers', () => ({ headers: async () => requestHeaders.current }));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));
vi.mock('./auth/server-session', () => ({ currentSession: async () => null }));

const { default: PfeLayout } = await import('./app/pfe/layout');

afterEach(() => {
  requestHeaders.current = new Headers();
});

describe('mise en page des pages /pfe', () => {
  it('sans session : la connexion, puis retour à la page demandée (N-10)', async () => {
    requestHeaders.current = new Headers({
      'x-pfe-requested-path': '/pfe/administration/affectations?etat=unassigned',
    });
    await expect(PfeLayout({ children: null })).rejects.toThrow(
      'NEXT_REDIRECT /connexion?returnTo=%2Fpfe%2Fadministration%2Faffectations%3Fetat%3Dunassigned',
    );
  });

  it('sans session ni page connue : la connexion, puis l’accueil du module', async () => {
    await expect(PfeLayout({ children: null })).rejects.toThrow(
      'NEXT_REDIRECT /connexion?returnTo=%2Fpfe',
    );
  });
});
