import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { isTeacher } from '../lib/session';
import { apiFailure, fakeApi, signedIn, STUDENT, TEACHER } from '../testing/fake-api';
import { Screen } from './screen';

const page = (
  <Screen section="/sujets" allow={isTeacher}>
    {(session) => <p>Contenu de {session.name}</p>}
  </Screen>
);

describe('cadre des pages', () => {
  it('affiche le contenu, la section courante et le nombre d’avis non lus', async () => {
    fakeApi(signedIn(TEACHER, 3));
    render(page);
    await screen.findByText('Contenu de Meriem Lounis');
    expect(screen.getByRole('link', { name: 'Mes sujets' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(await screen.findByRole('link', { name: 'Avis (3)' })).toBeTruthy();
  });

  it('refuse un rôle non admis, sans rendre le contenu', async () => {
    fakeApi(signedIn(STUDENT));
    render(page);
    await screen.findByText('Votre rôle ne donne pas accès à cette page.');
    expect(screen.queryByText(/Contenu de/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Sujets' })).toBeTruthy();
  });

  it('ne lit pas les avis d’un compte sans rôle', async () => {
    const calls = fakeApi(signedIn({ personId: 'tst-0001', name: 'Sans rôle', roles: [] }));
    render(<Screen section="">{() => <p>Contenu</p>}</Screen>);
    await screen.findByText('Votre rôle ne donne pas accès à cette page.');
    expect(calls.map((call) => call.route)).toEqual(['GET /api/v1/identity/me']);
  });

  it('propose de se reconnecter quand la session a pris fin', async () => {
    fakeApi({
      'GET /api/v1/identity/me': apiFailure(401, 'AUTH_TOKEN_EXPIRED', 'Votre session a expiré.'),
    });
    render(page);
    const link = await screen.findByRole('link', { name: 'Se reconnecter' });
    expect(link.getAttribute('href')).toBe('/connexion');
  });

  it('propose de réessayer quand la session ne se lit pas', async () => {
    let answer: unknown = apiFailure(503, 'SERVICE_UNAVAILABLE', 'Service indisponible.');
    fakeApi({ ...signedIn(TEACHER), 'GET /api/v1/identity/me': () => answer });
    render(page);
    await screen.findByText('Service indisponible.');
    answer = TEACHER;
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Contenu de Meriem Lounis')).toBeTruthy();
  });
});
