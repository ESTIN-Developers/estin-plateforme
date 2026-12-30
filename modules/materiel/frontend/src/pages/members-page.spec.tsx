import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Refusal, fakeApi, pageOf } from '../testing/fake-api';
import { renderPage } from '../testing/render-page';

const members = pageOf([
  {
    person: { id: 'ens-0002', name: 'Rayan Yahiaoui' },
    role: 'permanent',
    active: true,
    createdAt: '2026-12-01T09:00:00.000Z',
  },
]);

afterEach(() => vi.unstubAllGlobals());

describe('membres (E3)', () => {
  it('affiche les membres, change un rôle et désactive après confirmation', async () => {
    const calls = fakeApi('admin', {
      'GET /members': members,
      'PATCH /members/ens-0002': members.data[0],
    });
    vi.stubGlobal('confirm', () => true);
    renderPage('membres');
    const table = await screen.findByRole('table', { name: 'Membres du laboratoire' });
    expect(within(table).getByText('01/12/2026')).toBeTruthy();
    fireEvent.change(within(table).getByLabelText('Rôle de Rayan Yahiaoui'), {
      target: { value: 'team_lead' },
    });
    await screen.findByText("L'accès de Rayan Yahiaoui est à jour.");
    fireEvent.click(within(await screen.findByRole('table')).getByText('Désactiver'));
    await waitFor(() =>
      expect(calls.filter((call) => call.method === 'PATCH').map((call) => call.body)).toEqual([
        { role: 'team_lead' },
        { active: false },
      ]),
    );
  });

  it('montre les erreurs sous les champs, garde la saisie et place le focus', async () => {
    fakeApi('admin', {
      'GET /members': members,
      'POST /members': new Refusal(422, {
        code: 'VALIDATION_FAILED',
        message: 'La requête contient des champs invalides.',
        detail: {
          fields: [{ path: 'personId', rule: 'FORMAT', message: 'Identifiant invalide.' }],
        },
      }),
    });
    renderPage('membres');
    const input = (await screen.findByLabelText(/^Identifiant/)) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'karim' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un membre' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Identifiant invalide.');
    expect(input.value).toBe('karim');
    await waitFor(() => expect(document.activeElement).toBe(input));
  });

  it('n’est ni montrée ni chargée pour un responsable, et le menu ne la propose pas', async () => {
    const calls = fakeApi('team_lead', {});
    renderPage('membres');
    await screen.findByText(/ne donne pas accès à cette page/);
    expect(screen.queryByRole('link', { name: 'Membres' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Journal' })).toBeNull();
    expect(calls.map((call) => call.path)).toEqual(['/me']);
  });

  it('explique le refus à une personne qui n’est pas membre', async () => {
    fakeApi('guest', {
      'GET /me': new Refusal(403, {
        code: 'MATERIEL_NOT_A_MEMBER',
        message: "Vous n'êtes pas membre du laboratoire LITAN.",
      }),
    });
    renderPage('membres');
    expect((await screen.findByRole('alert')).textContent).toContain("n'êtes pas membre");
  });
});
