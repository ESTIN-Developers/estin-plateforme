import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  apiFailure,
  fakeApi,
  invalidFields,
  OFFICE,
  signedIn,
  STUDENT,
  TEACHER,
} from '../testing/fake-api';
import { defense, directory, slot } from '../testing/pfe';
import { DefenseListPage } from './defense-list-page';

const DEFENSES = 'GET /api/v1/pfe-stages/defenses';
const SLOTS = 'GET /api/v1/pfe-stages/defense-slots';
const CREATE = 'POST /api/v1/pfe-stages/defense-slots';
const ROOMS = 'GET /api/v1/core-data/rooms?active=true&pageSize=100&page=1';

const office = (routes: Record<string, unknown> = {}) =>
  fakeApi({
    ...signedIn(OFFICE),
    [DEFENSES]: {
      items: [
        defense({ id: 'a', subjectTitle: 'Intrusions' }),
        defense({ id: 'b', subjectTitle: 'Vision', status: 'archived' }),
      ],
    },
    [SLOTS]: { items: [slot(), slot({ id: 'slot-2', defenseId: 'a' })] },
    [ROOMS]: directory([{ id: 'sal-b101', label: 'Salle B101' }]),
    ...routes,
  });

const fill = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const openSlot = () => fireEvent.click(screen.getByRole('button', { name: 'Ouvrir la plage' }));
const form = () => screen.findByRole('option', { name: 'Salle B101' });

describe('page des soutenances selon le rôle', () => {
  it('étudiant : sa soutenance', async () => {
    fakeApi({ ...signedIn(STUDENT), [DEFENSES]: { items: [defense()] } });
    render(<DefenseListPage />);
    expect(await screen.findByRole('heading', { name: 'Rapport de soutenance' })).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('étudiant : dit quand elle sera programmée', async () => {
    fakeApi({ ...signedIn(STUDENT), [DEFENSES]: { items: [] } });
    render(<DefenseListPage />);
    expect(await screen.findByText(/n’est pas encore programmée/)).toBeTruthy();
  });

  it('enseignant : ses soutenances avec son rôle, sans les plages', async () => {
    const calls = fakeApi({
      ...signedIn(TEACHER),
      [DEFENSES]: {
        items: [
          defense({ id: 'a' }),
          defense({
            id: 'b',
            supervisorId: 'ens-0001',
            examiners: [
              { teacherId: 'ens-0010', role: 'president' },
              { teacherId: 'ens-0011', role: 'member' },
            ],
          }),
        ],
      },
    });
    render(<DefenseListPage />);
    const table = await screen.findByRole('table');
    expect(within(table).getByText('Encadrant')).toBeTruthy();
    expect(within(table).getByText('Président du jury')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Plages de soutenance' })).toBeNull();
    expect(calls.map((call) => call.route)).not.toContain(SLOTS);
  });

  it('scolarité : filtre par état et mène à la proposition', async () => {
    office();
    render(<DefenseListPage />);
    await screen.findByRole('option', { name: 'Archivée (1)' });
    fill(/^Afficher/, 'archived');
    expect(screen.queryByRole('link', { name: 'Intrusions' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Vision' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Proposer un planning' }).getAttribute('href')).toBe(
      '/pfe-stages/soutenances/proposition',
    );
  });
});

describe('plages de soutenance', () => {
  it('ouvre une plage aux heures d’Alger', async () => {
    const calls = office({ [CREATE]: slot() });
    render(<DefenseListPage />);
    await form();
    fill(/^Salle/, 'sal-b101');
    fill(/^Date/, '2099-06-20');
    fill(/^Début/, '09:00');
    fill(/^Fin/, '10:30');
    openSlot();
    expect(await screen.findByText('Plage ouverte.')).toBeTruthy();
    expect(calls.find((call) => call.route === CREATE)?.body).toEqual({
      roomId: 'sal-b101',
      startsAt: '2099-06-20T08:00:00.000Z',
      endsAt: '2099-06-20T09:30:00.000Z',
    });
    expect(screen.getByLabelText<HTMLInputElement>(/^Début/).value).toBe('');
  });

  it('laisse l’API signaler une saisie incomplète, sous le champ concerné', async () => {
    const calls = office({ [CREATE]: invalidFields({ startsAt: 'Indiquez la date et l’heure.' }) });
    render(<DefenseListPage />);
    await form();
    openSlot();
    await screen.findByText('Indiquez la date et l’heure.');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/^Date/)));
    expect(calls.find((call) => call.route === CREATE)?.body).toEqual({
      roomId: '',
      startsAt: '',
      endsAt: '',
    });
  });

  it('dit qu’une salle est déjà prise à ces heures', async () => {
    office({
      [CREATE]: apiFailure(409, 'PFE_STAGES_SLOT_OVERLAP', 'Cette salle a déjà une plage.'),
    });
    render(<DefenseListPage />);
    await form();
    openSlot();
    expect(await screen.findByText('Cette salle a déjà une plage.')).toBeTruthy();
  });

  it('ne supprime qu’une plage libre, après confirmation', async () => {
    const calls = office({ 'DELETE /api/v1/pfe-stages/defense-slots/slot-1': undefined });
    render(<DefenseListPage />);
    const buttons = await screen.findAllByRole('button', { name: /^Supprimer la plage du/ });
    expect(buttons).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Occupée : voir' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Supprimer la plage du 20\/06\/2099/ }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Supprimer' }));
    expect(await screen.findByText('Plage supprimée.')).toBeTruthy();
    expect(calls.map((call) => call.route)).toContain(
      'DELETE /api/v1/pfe-stages/defense-slots/slot-1',
    );
  });
});
