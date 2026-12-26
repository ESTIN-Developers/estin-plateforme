import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openPage } from '../lib/paths';
import type { Session } from '../lib/session';
import {
  apiFailure,
  fakeApi,
  invalidFields,
  OFFICE,
  signedIn,
  STUDENT,
  TEACHER,
} from '../testing/fake-api';
import { subject } from '../testing/subject';
import { SubjectPage } from './subject-page';
import type { Subject } from './types';

vi.mock('../lib/paths', async (original) => ({
  ...(await original<typeof import('../lib/paths')>()),
  openPage: vi.fn(),
}));

const BASE = `/api/v1/pfe-stages/subjects/${subject().id}`;
const BUTTONS = [
  'Soumettre',
  'Soumettre à nouveau',
  'Supprimer',
  'Valider',
  'Demander des modifications',
  'Refuser',
  'Commencer la vérification',
  'Réutiliser',
];

function open(session: Session, shown: Subject, routes: Record<string, unknown> = {}) {
  let current = shown;
  const calls = fakeApi({
    ...signedIn(session),
    [`GET ${BASE}`]: () => current,
    [`GET ${BASE}/events`]: { items: [] },
    'GET /api/v1/pfe-stages/subjects/quota': { academicYear: '2026-2027', used: 1, limit: 3 },
    ...routes,
  });
  render(<SubjectPage params={{ id: shown.id }} />);
  return { calls, become: (next: Subject) => (current = next) };
}

const offered = () =>
  BUTTONS.filter((label) => screen.queryByRole('button', { name: new RegExp(`^${label}( «|$)`) }));
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const inDialog = (name: string) =>
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }));

beforeEach(() => vi.mocked(openPage).mockClear());

describe('page d’un sujet : actions selon le rôle et l’état', () => {
  it.each<[string, Session, Partial<Subject>, string[]]>([
    ['auteur, brouillon', TEACHER, {}, ['Soumettre', 'Supprimer']],
    ['auteur, renvoyé', TEACHER, { status: 'changes_requested' }, ['Soumettre à nouveau']],
    ['auteur, soumis', TEACHER, { status: 'submitted' }, []],
    ['autre enseignant', TEACHER, { status: 'approved', supervisorId: 'ens-0009' }, []],
    [
      'auteur, année précédente',
      TEACHER,
      { status: 'approved', academicYear: '2025-2026' },
      ['Réutiliser'],
    ],
    [
      'scolarité, soumis',
      OFFICE,
      { status: 'submitted' },
      ['Valider', 'Demander des modifications', 'Refuser', 'Commencer la vérification'],
    ],
    [
      'scolarité, en vérification',
      OFFICE,
      { status: 'in_review' },
      ['Valider', 'Demander des modifications', 'Refuser'],
    ],
    ['scolarité, validé', OFFICE, { status: 'approved' }, []],
    ['étudiant', STUDENT, { status: 'approved' }, []],
  ])('%s', async (_case, session, changes, expected) => {
    open(session, subject(changes));
    await screen.findByRole('heading', { level: 1, name: subject().title });
    await waitFor(() => expect(offered()).toEqual(expected));
  });

  it('empêche de soumettre un brouillon incomplet et dit ce qui manque', async () => {
    open(TEACHER, subject({ problem: '', specialties: [] }));
    const button = await screen.findByRole<HTMLButtonElement>('button', { name: 'Soumettre' });
    expect(button.disabled).toBe(true);
    expect(
      screen.getByText('À compléter avant de soumettre : problématique, spécialités.'),
    ).toBeTruthy();
  });

  it('soumet après confirmation, affiche le nouvel état et donne le focus au message', async () => {
    const page = open(TEACHER, subject(), {
      [`POST ${BASE}/submission`]: () => {
        page.become(subject({ status: 'submitted', updatedAt: '2026-10-02T08:00:00.000Z' }));
        return subject();
      },
    });
    await screen.findByRole('button', { name: 'Soumettre' });
    press('Soumettre');
    inDialog('Soumettre');
    const notice = await screen.findByText('Sujet soumis à la scolarité.');
    await screen.findByText('Soumis');
    await waitFor(() => expect(document.activeElement?.contains(notice)).toBe(true));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText(/il n’est plus modifiable/)).toBeTruthy();
  });

  it('garde la fenêtre ouverte avec le message de l’API en cas de refus', async () => {
    open(TEACHER, subject(), {
      [`POST ${BASE}/submission`]: apiFailure(409, 'X', 'Limite de 3 sujets atteinte.'),
    });
    await screen.findByRole('button', { name: 'Soumettre' });
    press('Soumettre');
    inDialog('Soumettre');
    expect(
      await within(screen.getByRole('dialog')).findByText('Limite de 3 sujets atteinte.'),
    ).toBeTruthy();
    inDialog('Annuler');
    expect(screen.queryByRole('dialog')).toBeNull();
    press('Soumettre');
    expect(screen.queryByText('Limite de 3 sujets atteinte.')).toBeNull();
  });

  it('supprime un brouillon puis revient à la liste', async () => {
    const { calls } = open(TEACHER, subject(), { [`DELETE ${BASE}`]: undefined });
    await screen.findByRole('button', { name: 'Supprimer' });
    press('Supprimer');
    inDialog('Supprimer');
    await waitFor(() => expect(openPage).toHaveBeenCalledWith('/sujets'));
    expect(calls.map((call) => call.route)).toContain(`DELETE ${BASE}`);
  });

  it('exige un motif pour refuser : l’erreur de l’API s’affiche sous le champ', async () => {
    const { calls } = open(OFFICE, subject({ status: 'submitted' }), {
      [`POST ${BASE}/decision`]: invalidFields({ reason: 'Indiquez un motif.' }),
    });
    await screen.findByRole('button', { name: 'Refuser' });
    press('Refuser');
    inDialog('Refuser');
    await screen.findByText('Indiquez un motif.');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/^Motif/)));
    expect(calls.at(-1)?.body).toEqual({ decision: 'rejection', reason: '' });
  });

  it.each([
    ['Valider', 'Valider', { decision: 'approval' }],
    [
      'Demander des modifications',
      'Demander des modifications',
      { decision: 'change_request', reason: 'Précisez le périmètre.' },
    ],
  ])('envoie la décision « %s »', async (button, confirm, body) => {
    const { calls } = open(OFFICE, subject({ status: 'in_review' }), {
      [`POST ${BASE}/decision`]: subject({ status: 'approved' }),
    });
    await screen.findByRole('button', { name: button });
    press(button);
    if ('reason' in body) {
      fireEvent.change(screen.getByLabelText(/^Motif/), { target: { value: body.reason } });
    }
    inDialog(confirm);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(calls.find((call) => call.route === `POST ${BASE}/decision`)?.body).toEqual(body);
  });

  it('montre le motif et l’historique à l’auteur, jamais à un étudiant', async () => {
    open(TEACHER, subject({ status: 'rejected', reason: 'Hors du champ de la formation.' }), {
      [`GET ${BASE}/events`]: {
        items: [
          {
            id: 'e1',
            fromStatus: 'submitted',
            toStatus: 'rejected',
            actorId: 'adm-0001',
            reason: null,
            createdAt: '2026-10-02T09:00:00.000Z',
          },
        ],
      },
    });
    expect(await screen.findByText('Motif du refus')).toBeTruthy();
    expect(await screen.findByText(/^Scolarité,/)).toBeTruthy();
  });

  it('ne demande pas l’historique pour un étudiant', async () => {
    const { calls } = open(STUDENT, subject({ status: 'approved' }));
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('heading', { name: 'Historique' })).toBeNull();
    expect(calls.map((call) => call.route)).not.toContain(`GET ${BASE}/events`);
  });

  it('dit qu’un sujet caché n’existe pas, sans proposer de réessayer', async () => {
    open(STUDENT, subject(), {
      [`GET ${BASE}`]: apiFailure(404, 'RESOURCE_NOT_FOUND', 'Ce sujet n’existe pas.'),
    });
    expect(await screen.findByText('Ce sujet n’existe pas.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
  });
});
