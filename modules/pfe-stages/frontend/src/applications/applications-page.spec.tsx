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
import { ApplicationsPage } from './applications-page';

const API = '/api/v1/pfe-stages';
const select = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('mes candidatures (étudiant)', () => {
  const routes = (applications: unknown[], assignments: unknown[] = []) => ({
    ...signedIn(STUDENT),
    ...NAMES,
    [`GET ${API}/applications`]: { items: applications },
    [`GET ${API}/assignments`]: { items: assignments },
    [`GET ${API}/applications/settings`]: { maxApplications: 3 },
  });

  it('montre l’état et le motif de chacune, et ne retire que celles en attente', async () => {
    fakeApi(
      routes([
        application(),
        application({ id: 'b', status: 'rejected', reason: 'Profil orienté données.' }),
        application({ id: 'c', status: 'rejected', autoReason: 'student_assigned' }),
      ]),
    );
    render(<ApplicationsPage />);
    expect(await screen.findByText('Motif : Profil orienté données.')).toBeTruthy();
    expect(screen.getByText('Motif : Vous avez été affecté à un autre sujet.')).toBeTruthy();
    expect(screen.getByText('En attente : 1 sur 3 candidatures permises.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Retirer/ })).toHaveLength(1);
    expect(screen.getByText(/Vous n’avez pas encore d’affectation/)).toBeTruthy();
  });

  it('met l’affectation en tête et garde les annulées avec leur motif', async () => {
    fakeApi(
      routes(
        [],
        [
          assignment(),
          assignment({
            id: 'old',
            subjectTitle: 'Ancien sujet',
            status: 'cancelled',
            reason: 'Organisme indisponible.',
            cancelledAt: '2026-11-05T08:00:00.000Z',
          }),
        ],
      ),
    );
    render(<ApplicationsPage />);
    expect(await screen.findByText(/Encadrant : Meriem Lounis\. Affecté le/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Affectations annulées' })).toBeTruthy();
    expect(screen.getByText('Motif : Organisme indisponible.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Voir les sujets' })).toBeNull();
  });

  it('invite à voir les sujets quand rien n’a été envoyé', async () => {
    fakeApi(routes([]));
    render(<ApplicationsPage />);
    expect(await screen.findByText('Aucune candidature envoyée.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Voir les sujets' })).toBeTruthy();
  });

  it('propose de réessayer quand une lecture échoue', async () => {
    let answer: unknown = apiFailure(503, 'SERVICE_UNAVAILABLE', 'Service indisponible.');
    fakeApi({ ...routes([]), [`GET ${API}/assignments`]: () => answer });
    render(<ApplicationsPage />);
    await screen.findByText('Service indisponible.');
    answer = { items: [] };
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Aucune candidature envoyée.')).toBeTruthy();
  });
});

describe('candidatures reçues (enseignant)', () => {
  const routes = (applications: unknown[]) => ({
    ...signedIn(TEACHER),
    ...NAMES,
    [`GET ${API}/applications`]: { items: applications },
    [`GET ${API}/subjects`]: {
      items: [
        subject({ status: 'approved' }),
        subject({ id: 'b', title: 'Vision', status: 'approved', capacity: 1 }),
      ],
    },
    [`GET ${API}/assignments`]: { items: [] },
  });

  it('montre d’abord celles en attente, filtrables par sujet et par état', async () => {
    fakeApi(
      routes([
        application(),
        application({ id: 'b', studentId: 'etu-0084', subjectId: 'b', subjectTitle: 'Vision' }),
        application({ id: 'c', status: 'withdrawn', motivation: 'Candidature abandonnée.' }),
      ]),
    );
    render(<ApplicationsPage />);
    await screen.findByText('Places libres : 2 sur 2');
    expect(screen.queryByText('Candidature abandonnée.')).toBeNull();
    expect(screen.getAllByRole('button', { name: /^Accepter/ })).toHaveLength(2);
    select('Sujet', 'b');
    expect(screen.getAllByRole('button', { name: /^Accepter/ })).toHaveLength(1);
    expect(screen.getByRole('option', { name: 'En attente (1)' })).toBeTruthy();
    select('État', 'accepted');
    expect(screen.getByText('Aucune candidature ne correspond à ces filtres.')).toBeTruthy();
  });

  it('dit quand aucune candidature n’est arrivée', async () => {
    fakeApi(routes([]));
    render(<ApplicationsPage />);
    expect(await screen.findByText(/^Aucune candidature\./)).toBeTruthy();
  });
});

describe('candidatures de l’année (scolarité)', () => {
  function open(routes: Record<string, unknown> = {}) {
    const calls = fakeApi({
      ...signedIn(OFFICE),
      ...NAMES,
      [`GET ${API}/applications`]: {
        items: [
          application(),
          application({
            id: 'b',
            studentId: 'etu-0084',
            status: 'rejected',
            autoReason: 'subject_full',
          }),
        ],
      },
      [`GET ${API}/applications/settings`]: { maxApplications: 3 },
      ...routes,
    });
    render(<ApplicationsPage />);
    return calls;
  }
  const limit = () => screen.findByLabelText('Candidatures en attente par étudiant');
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la limite' }));
  const sent = (calls: ReturnType<typeof open>) =>
    calls.find((call) => call.route === `PUT ${API}/applications/settings`)?.body;

  it('liste en lecture seule, filtrée par état, avec les refus du système', async () => {
    open();
    const table = await screen.findByRole('table');
    expect(await within(table).findByText('Lina Haddad')).toBeTruthy();
    expect(within(table).getByText('Sujet complet.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Accepter|Refuser/ })).toBeNull();
    select('État', 'pending');
    expect(screen.getByText('1 candidature')).toBeTruthy();
    expect(within(table).queryByText('Lina Haddad')).toBeNull();
  });

  it.each([
    ['5', 5, 'Limite enregistrée : 5 candidatures en attente par étudiant.'],
    ['', null, 'Limite retirée.'],
  ])('enregistre la limite « %s »', async (typed, value, message) => {
    const calls = open({
      [`PUT ${API}/applications/settings`]: { maxApplications: value },
    });
    fireEvent.change(await limit(), { target: { value: typed } });
    save();
    expect(await screen.findByText(message)).toBeTruthy();
    expect(sent(calls)).toEqual({ maxApplications: value });
  });

  it('laisse l’API refuser une saisie qui n’est pas un nombre, sans retirer la limite', async () => {
    const calls = open({
      [`PUT ${API}/applications/settings`]: invalidFields({
        maxApplications: 'Ce champ doit être un nombre entier.',
      }),
    });
    fireEvent.change(await limit(), { target: { value: 'trois' } });
    save();
    expect(await screen.findByText('Ce champ doit être un nombre entier.')).toBeTruthy();
    expect(sent(calls)).toEqual({ maxApplications: 'trois' });
    await waitFor(async () => expect(document.activeElement).toBe(await limit()));
  });
});
