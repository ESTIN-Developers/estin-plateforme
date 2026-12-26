import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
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
import { internship } from '../testing/internship';
import { InternshipPage } from './internship-page';
import type { Internship } from './types';

const PATH = `/api/v1/pfe-stages/internships/${internship().id}`;
const ACTIONS = ['Corriger', 'Retirer', 'Valider', 'Refuser', 'Imprimer la convention'];

function open(session: Session, shown: Internship, routes: Record<string, unknown> = {}) {
  let current = shown;
  const calls = fakeApi({ ...signedIn(session), [`GET ${PATH}`]: () => current, ...routes });
  render(<InternshipPage params={{ id: shown.id }} />);
  return { calls, become: (next: Internship) => (current = next) };
}

const offered = () =>
  ACTIONS.filter(
    (name) => screen.queryByRole('button', { name }) ?? screen.queryByRole('link', { name }),
  );
const shown = () =>
  screen.findByRole('heading', { level: 1, name: 'Stage chez Soummam Logistique' });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const inDialog = (name: string) =>
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }));
const sent = (calls: { route: string; body: unknown }[], route: string) =>
  calls.filter((call) => call.route === route).map((call) => call.body);

describe('déclaration de stage : actions selon le rôle et l’état', () => {
  it.each<[string, Session, Partial<Internship>, string[]]>([
    ['auteur, en attente', STUDENT, {}, ['Corriger', 'Retirer']],
    ['auteur, validée', STUDENT, { status: 'approved' }, ['Imprimer la convention']],
    ['auteur, refusée', STUDENT, { status: 'rejected' }, []],
    ['auteur, retirée', STUDENT, { status: 'withdrawn' }, []],
    ['scolarité, en attente', OFFICE, {}, ['Valider', 'Refuser']],
    ['scolarité, validée', OFFICE, { status: 'approved' }, ['Imprimer la convention']],
    ['encadrant, en attente', TEACHER, {}, []],
    ['encadrant, validée', TEACHER, { status: 'approved' }, ['Imprimer la convention']],
  ])('%s', async (_case, session, changes, expected) => {
    open(session, internship(changes));
    await shown();
    expect(offered()).toEqual(expected);
  });

  it('montre tout ce qui est déclaré et le motif d’un refus', async () => {
    open(TEACHER, internship({ status: 'rejected', reason: 'Organisme sans co-encadrant.' }));
    await shown();
    expect(screen.getByText('Organisme sans co-encadrant.')).toBeTruthy();
    expect(screen.getByText('Du 1 février 2027 au 31 mai 2027')).toBeTruthy();
    expect(screen.getByText(/Nouveau quai, port de Béjaïa/).textContent).toContain('Algérie');
    expect(screen.queryByText('Accord de partenariat')).toBeNull();
  });

  it('retire après confirmation et donne le focus au message', async () => {
    const page = open(STUDENT, internship(), {
      [`POST ${PATH}/withdrawal`]: () => {
        page.become(internship({ status: 'withdrawn', updatedAt: '2026-12-02T09:00:00.000Z' }));
        return internship();
      },
    });
    await shown();
    press('Retirer');
    inDialog('Retirer la déclaration');
    const notice = await screen.findByText('Déclaration retirée.');
    await screen.findByText('Retirée');
    await waitFor(() => expect(document.activeElement?.contains(notice)).toBe(true));
  });

  it('valide un stage en Algérie sans parler de partenariat', async () => {
    const { calls } = open(OFFICE, internship(), { [`POST ${PATH}/decision`]: internship() });
    await shown();
    press('Valider');
    expect(screen.queryByRole('checkbox')).toBeNull();
    inDialog('Valider');
    await screen.findByText('Déclaration validée.');
    expect(sent(calls, `POST ${PATH}/decision`)).toEqual([{ decision: 'approval' }]);
  });

  it('exige l’accord de partenariat à l’étranger et dit pourquoi', async () => {
    const refusal = apiFailure(
      409,
      'PFE_STAGES_INTERNSHIP_PARTNERSHIP_REQUIRED',
      'Ce stage est à l’étranger : confirmez l’accord de partenariat signé avant de le valider.',
    );
    let answer: unknown = refusal;
    const { calls } = open(OFFICE, internship({ organizationCountry: 'FR' }), {
      [`POST ${PATH}/decision`]: () => answer,
    });
    await shown();
    press('Valider');
    expect(screen.getByText(/il ne peut pas être validé \(art. 2/)).toBeTruthy();
    inDialog('Valider');
    expect(await screen.findByText(/confirmez l’accord de partenariat signé/)).toBeTruthy();
    answer = internship({ status: 'approved' });
    fireEvent.click(screen.getByRole('checkbox'));
    inDialog('Valider');
    await screen.findByText('Déclaration validée.');
    expect(sent(calls, `POST ${PATH}/decision`)).toEqual([
      { decision: 'approval', partnershipConfirmed: false },
      { decision: 'approval', partnershipConfirmed: true },
    ]);
  });

  it('exige un motif pour refuser : l’erreur de l’API s’affiche sous le champ', async () => {
    const { calls } = open(OFFICE, internship(), {
      [`POST ${PATH}/decision`]: invalidFields({ reason: 'Saisissez au moins 10 caractères.' }),
    });
    await shown();
    press('Refuser');
    fireEvent.change(screen.getByLabelText(/^Motif du refus/), { target: { value: 'Non' } });
    inDialog('Refuser');
    await screen.findByText('Saisissez au moins 10 caractères.');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText(/^Motif du refus/)),
    );
    expect(sent(calls, `POST ${PATH}/decision`)).toEqual([
      { decision: 'rejection', reason: 'Non' },
    ]);
  });

  it('garde la fenêtre ouverte avec le message de l’API quand l’état a changé', async () => {
    open(OFFICE, internship(), {
      [`POST ${PATH}/decision`]: apiFailure(
        409,
        'PFE_STAGES_INTERNSHIP_ASSIGNMENT_CANCELLED',
        'L’affectation de ce PFE a été annulée.',
      ),
    });
    await shown();
    press('Valider');
    inDialog('Valider');
    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByText('L’affectation de ce PFE a été annulée.')).toBeTruthy();
  });

  it('dit qu’une déclaration cachée n’existe pas', async () => {
    open(TEACHER, internship(), {
      [`GET ${PATH}`]: apiFailure(404, 'RESOURCE_NOT_FOUND', 'Cette déclaration n’existe pas.'),
    });
    expect(await screen.findByText('Cette déclaration n’existe pas.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
  });
});
