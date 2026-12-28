import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { application, assignment, NAMES } from '../testing/application';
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
import { AssignmentsPage } from './assignments-page';

const API = '/api/v1/pfe-stages';
const STUDENTS = '/api/v1/core-data/students?level=3CS&status=enrolled';
const select = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const dialog = () => within(screen.getByRole('dialog'));
const table = () => within(screen.getByRole('table'));

const open = assignment();
const cancelled = assignment({
  id: 'old',
  studentId: 'etu-0084',
  status: 'cancelled',
  reason: 'Organisme indisponible.',
  cancelledAt: '2026-11-05T08:00:00.000Z',
});

function office(routes: Record<string, unknown> = {}) {
  const calls = fakeApi({
    ...signedIn(OFFICE),
    ...NAMES,
    [`GET ${API}/assignments?includeCancelled=true`]: { items: [open, cancelled] },
    [`GET ${API}/subjects`]: {
      items: [
        subject({ status: 'approved' }),
        subject({ id: 'free', title: 'Vision', status: 'approved' }),
        subject({ id: 'full', title: 'Complet', status: 'closed' }),
        subject({ id: 'draft', title: 'Brouillon' }),
      ],
    },
    [`GET ${API}/applications`]: {
      items: [application({ studentId: 'etu-0084', status: 'pending' })],
    },
    ...routes,
  });
  render(<AssignmentsPage />);
  return calls;
}
const sent = (calls: ReturnType<typeof office>, route: string) =>
  calls.find((call) => call.route === route)?.body;

describe('affectations selon le rôle', () => {
  it('enseignant : ses étudiants, sans action', async () => {
    fakeApi({ ...signedIn(TEACHER), ...NAMES, [`GET ${API}/assignments`]: { items: [open] } });
    render(<AssignmentsPage />);
    expect(await screen.findByText('Karim Ouali')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Annuler|Changer/ })).toBeNull();
  });

  it('étudiant : accès réservé', async () => {
    fakeApi(signedIn(STUDENT));
    render(<AssignmentsPage />);
    expect(await screen.findByText('Accès réservé')).toBeTruthy();
  });
});

describe('affectations (scolarité)', () => {
  it('montre les annulées seulement sur demande, avec leur motif', async () => {
    office();
    expect(await screen.findByText('1 étudiant affecté')).toBeTruthy();
    expect(screen.queryByText('Motif : Organisme indisponible.')).toBeNull();
    fireEvent.click(screen.getByLabelText('Afficher aussi les affectations annulées'));
    expect(screen.getByText('Motif : Organisme indisponible.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Annuler l’affectation/ })).toHaveLength(1);
  });

  it('annule avec un motif, que l’API exige', async () => {
    const route = `POST ${API}/assignments/${open.id}/cancellation`;
    let answer: unknown = invalidFields({ reason: 'Indiquez un motif.' });
    const calls = office({ [route]: () => answer });
    fireEvent.click(
      await screen.findByRole('button', { name: 'Annuler l’affectation de Karim Ouali' }),
    );
    fireEvent.click(dialog().getByRole('button', { name: 'Annuler l’affectation' }));
    expect(await dialog().findByText('Indiquez un motif.')).toBeTruthy();

    answer = assignment({ status: 'cancelled' });
    fireEvent.change(dialog().getByLabelText(/^Motif/), {
      target: { value: 'Abandon de la formation.' },
    });
    fireEvent.click(dialog().getByRole('button', { name: 'Annuler l’affectation' }));
    expect(await screen.findByText('Affectation annulée. L’étudiant a été prévenu.')).toBeTruthy();
    expect(calls.filter((call) => call.route === route).at(-1)?.body).toEqual({
      reason: 'Abandon de la formation.',
    });
  });

  it('ne propose que les autres sujets validés où il reste une place', async () => {
    const route = `POST ${API}/assignments/${open.id}/change`;
    const calls = office({ [route]: assignment({ subjectId: 'free' }) });
    fireEvent.click(await screen.findByRole('button', { name: 'Changer de sujet : Karim Ouali' }));
    expect(
      dialog()
        .getAllByRole<HTMLOptionElement>('option')
        .map((option) => option.value),
    ).toEqual(['', 'free']);
    select(/^Nouveau sujet/, 'free');
    fireEvent.change(dialog().getByLabelText(/^Motif/), {
      target: { value: 'Demande de l’organisme.' },
    });
    fireEvent.click(dialog().getByRole('button', { name: 'Changer de sujet' }));
    expect(await screen.findByText('Sujet changé. L’étudiant a été prévenu.')).toBeTruthy();
    expect(sent(calls, route)).toEqual({ subjectId: 'free', reason: 'Demande de l’organisme.' });
  });

  it('dit pourquoi le changement est impossible sans place ailleurs', async () => {
    office({ [`GET ${API}/subjects`]: { items: [subject({ status: 'approved' })] } });
    const button = await screen.findByRole<HTMLButtonElement>('button', {
      name: /^Changer de sujet/,
    });
    expect(button.disabled).toBe(true);
    expect(screen.getByText('Aucun autre sujet validé n’a de place libre.')).toBeTruthy();
  });

  it('affiche le refus de l’API quand la soutenance est programmée', async () => {
    office({
      [`POST ${API}/assignments/${open.id}/cancellation`]: apiFailure(
        409,
        'PFE_STAGES_DEFENSE_SCHEDULED',
        'La soutenance de cet étudiant est programmée.',
      ),
    });
    fireEvent.click(await screen.findByRole('button', { name: /^Annuler l’affectation de/ }));
    fireEvent.click(dialog().getByRole('button', { name: 'Annuler l’affectation' }));
    expect(await dialog().findByText('La soutenance de cet étudiant est programmée.')).toBeTruthy();
  });

  it('liste les inscrits de 3CS sans affectation active, toutes pages lues', async () => {
    const student = (id: string, firstName: string) => ({
      id,
      firstName,
      lastName: 'Test',
      registrationNumber: `2022-${id.slice(4)}`,
    });
    office({
      [`GET ${STUDENTS}&page=1&pageSize=100`]: {
        data: [student('etu-0083', 'Affecté'), student('etu-0084', 'Annulé')],
        pagination: { totalPages: 2 },
      },
      [`GET ${STUDENTS}&page=2&pageSize=100`]: {
        data: [student('etu-0085', 'Absent')],
        pagination: { totalPages: 2 },
      },
    });
    await screen.findByRole('table');
    select('Afficher', 'unassigned');
    expect(await screen.findByText(/^2 étudiants de 3CS sans affectation, sur 3/)).toBeTruthy();
    const rows = table()
      .getAllByRole('row')
      .slice(1)
      .map((row) => [...row.querySelectorAll('td')].map((cell) => cell.textContent));
    expect(rows).toEqual([
      ['Annulé Test', '2022-0084', '1'],
      ['Absent Test', '2022-0085', '0'],
    ]);
  });

  it('propose de réessayer quand le référentiel ne répond pas', async () => {
    let answer: unknown = apiFailure(503, 'SERVICE_UNAVAILABLE', 'Référentiel indisponible.');
    office({ [`GET ${STUDENTS}&page=1&pageSize=100`]: () => answer });
    await screen.findByRole('table');
    select('Afficher', 'unassigned');
    await screen.findByText('Référentiel indisponible.');
    answer = { data: [], pagination: { totalPages: 0 } };
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    await waitFor(() =>
      expect(screen.getByText('Tous les étudiants de 3CS ont une affectation.')).toBeTruthy(),
    );
  });
});
