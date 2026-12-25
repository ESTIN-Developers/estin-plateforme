import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Assignment } from '../assignments/types';
import { SubjectPage } from '../subjects/subject-page';
import type { Subject } from '../subjects/types';
import { application, assignment, NAMES } from '../testing/application';
import { apiFailure, fakeApi, signedIn, TEACHER } from '../testing/fake-api';
import { subject } from '../testing/subject';
import type { Application } from './types';

const SUBJECT = `/api/v1/pfe-stages/subjects/${subject().id}`;
const LIST = `GET /api/v1/pfe-stages/applications?subjectId=${subject().id}`;
const ASSIGN = 'POST /api/v1/pfe-stages/assignments';

const karim = application();
const lina = application({ id: 'lina', studentId: 'etu-0084' });

function open(
  state: {
    shown?: Partial<Subject>;
    applications?: Application[];
    assignments?: Assignment[];
  } = {},
  routes: Record<string, unknown> = {},
) {
  let applications = state.applications ?? [karim, lina];
  const calls = fakeApi({
    ...signedIn(TEACHER),
    ...NAMES,
    [`GET ${SUBJECT}`]: subject({ status: 'approved', ...state.shown }),
    [`GET ${SUBJECT}/events`]: { items: [] },
    'GET /api/v1/pfe-stages/subjects/quota': { academicYear: '2026-2027', used: 1, limit: 3 },
    'GET /api/v1/pfe-stages/assignments': { items: state.assignments ?? [] },
    [LIST]: () => ({ items: applications }),
    ...routes,
  });
  render(<SubjectPage params={{ id: subject().id }} />);
  return { calls, become: (next: Application[]) => (applications = next) };
}

const dialog = () => within(screen.getByRole('dialog'));
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const accept = 'Accepter la candidature de Karim Ouali';

describe('candidatures sur la fiche d’un sujet, pour son encadrant', () => {
  it('donne les places libres, la motivation, et filtre par état', async () => {
    open({
      applications: [
        karim,
        application({
          id: 'lina',
          studentId: 'etu-0084',
          status: 'rejected',
          autoReason: 'student_assigned',
        }),
      ],
    });
    expect(await screen.findByText('Places libres : 2 sur 2')).toBeTruthy();
    expect(screen.getByText(karim.motivation)).toBeTruthy();
    expect(await screen.findByText('Karim Ouali')).toBeTruthy();
    expect(screen.queryByText(/Étudiant affecté à un autre sujet/)).toBeNull();
    fireEvent.change(screen.getByLabelText('État'), { target: { value: 'rejected' } });
    expect(screen.getByText('Motif du refus : Étudiant affecté à un autre sujet.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Accepter/ })).toBeNull();
  });

  it('dit la conséquence avant d’affecter, puis affecte', async () => {
    const page = open(
      {},
      {
        [ASSIGN]: () => {
          page.become([application({ status: 'accepted' }), lina]);
          return assignment();
        },
      },
    );
    fireEvent.click(await screen.findByRole('button', { name: accept }));
    expect(dialog().getByText(/Ses autres candidatures en attente seront refusées/)).toBeTruthy();
    expect(dialog().queryByText(/dernière place/)).toBeNull();
    fireEvent.click(dialog().getByRole('button', { name: 'Affecter l’étudiant' }));
    const notice = await screen.findByText(`Karim Ouali est affecté à « ${subject().title} ».`);
    await waitFor(() => expect(document.activeElement?.contains(notice)).toBe(true));
    expect(page.calls.find((call) => call.route === ASSIGN)?.body).toEqual({
      applicationId: karim.id,
    });
  });

  it('prévient quand c’est la dernière place', async () => {
    open({ assignments: [assignment({ studentId: 'etu-0001' })] });
    fireEvent.click(await screen.findByRole('button', { name: accept }));
    expect(dialog().getByText(/C’est la dernière place/)).toBeTruthy();
  });

  it('ne permet plus d’accepter quand le sujet est complet, et le dit', async () => {
    open({ shown: { status: 'closed', capacity: 1 }, assignments: [assignment()] });
    const button = await screen.findByRole<HTMLButtonElement>('button', { name: accept });
    expect(button.disabled).toBe(true);
    expect(screen.getAllByText(/Toutes les places sont prises/)).toHaveLength(2);
    expect(screen.getByRole('button', { name: /^Refuser la candidature de Karim/ })).toBeTruthy();
  });

  it('refuse avec un motif facultatif', async () => {
    const route = `POST /api/v1/pfe-stages/applications/${karim.id}/rejection`;
    const page = open({}, { [route]: application({ status: 'rejected' }) });
    fireEvent.click(await screen.findByRole('button', { name: /^Refuser la candidature de Kari/ }));
    fireEvent.change(dialog().getByLabelText('Motif (facultatif)'), {
      target: { value: 'Prérequis manquants.' },
    });
    press('Refuser la candidature');
    expect(await screen.findByText('Candidature refusée.')).toBeTruthy();
    expect(page.calls.find((call) => call.route === route)?.body).toEqual({
      reason: 'Prérequis manquants.',
    });
  });

  it('garde la fenêtre ouverte avec le message de l’API', async () => {
    open({}, { [ASSIGN]: apiFailure(409, 'X', 'Cet étudiant est déjà affecté à un sujet.') });
    fireEvent.click(await screen.findByRole('button', { name: accept }));
    fireEvent.click(dialog().getByRole('button', { name: 'Affecter l’étudiant' }));
    expect(await dialog().findByText('Cet étudiant est déjà affecté à un sujet.')).toBeTruthy();
  });

  it('dit qu’il n’y a aucune candidature', async () => {
    open({ applications: [] });
    expect(await screen.findByText('Aucune candidature pour ce sujet.')).toBeTruthy();
  });

  it('n’affiche rien pour un sujet d’une année précédente', async () => {
    open({ shown: { academicYear: '2025-2026' }, applications: [] });
    await screen.findByRole('heading', { level: 1 });
    await waitFor(() => expect(screen.queryByText('Chargement…')).toBeNull());
    expect(screen.queryByRole('heading', { name: 'Candidatures' })).toBeNull();
  });
});
