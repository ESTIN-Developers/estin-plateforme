import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Assignment } from '../assignments/types';
import { SubjectPage } from '../subjects/subject-page';
import type { Subject } from '../subjects/types';
import { application, assignment, NAMES } from '../testing/application';
import { apiFailure, fakeApi, invalidFields, signedIn, STUDENT } from '../testing/fake-api';
import { subject } from '../testing/subject';
import type { Application } from './types';

const SUBJECT = `/api/v1/pfe-stages/subjects/${subject().id}`;
const APPLICATIONS = '/api/v1/pfe-stages/applications';
const MOTIVATION = 'La sécurité des réseaux est mon projet professionnel.';

interface State {
  shown?: Partial<Subject>;
  applications?: Application[];
  assignments?: Assignment[];
  maxApplications?: number | null;
}

function open(state: State = {}, routes: Record<string, unknown> = {}) {
  let applications = state.applications ?? [];
  const calls = fakeApi({
    ...signedIn(STUDENT),
    ...NAMES,
    [`GET ${SUBJECT}`]: subject({ status: 'approved', ...state.shown }),
    [`GET ${APPLICATIONS}`]: () => ({ items: applications }),
    'GET /api/v1/pfe-stages/assignments': { items: state.assignments ?? [] },
    [`GET ${APPLICATIONS}/settings`]: { maxApplications: state.maxApplications ?? null },
    ...routes,
  });
  render(<SubjectPage params={{ id: subject().id }} />);
  return { calls, become: (next: Application[]) => (applications = next) };
}

const field = () => screen.queryByLabelText(/^Message de motivation/);
const elsewhere = application({ id: 'other', subjectId: 'other', subjectTitle: 'Autre sujet' });

describe('candidater depuis la fiche d’un sujet', () => {
  it.each<[string, State, RegExp]>([
    ['affecté à ce sujet', { assignments: [assignment()] }, /Vous êtes affecté à ce sujet/],
    [
      'affecté ailleurs',
      { assignments: [assignment({ subjectId: 'other' })] },
      /Vous êtes déjà affecté à un sujet/,
    ],
    ['sujet complet', { shown: { status: 'closed' } }, /Ce sujet est complet/],
    [
      'limite atteinte',
      { applications: [elsewhere], maxApplications: 1 },
      /limite de 1 candidature en attente/,
    ],
    ['déjà candidaté', { applications: [application()] }, /Vous avez déjà candidaté à ce sujet/],
    [
      'candidature retirée',
      { applications: [application({ status: 'withdrawn' })] },
      /vous ne pouvez pas en envoyer une autre/,
    ],
  ])('sans formulaire et en disant pourquoi : %s', async (_case, state, why) => {
    open(state);
    expect(await screen.findByText(why)).toBeTruthy();
    expect(field()).toBeNull();
  });

  it('une affectation annulée ne bloque pas', async () => {
    open({ assignments: [assignment({ subjectId: 'other', status: 'cancelled' })] });
    expect(await screen.findByLabelText(/^Message de motivation/)).toBeTruthy();
  });

  it('dit le motif d’un refus décidé par le système', async () => {
    open({ applications: [application({ status: 'rejected', autoReason: 'subject_full' })] });
    expect(await screen.findByText('Motif : Le sujet a atteint sa capacité.')).toBeTruthy();
  });

  it('compte les caractères qui manquent puis ceux qui restent', async () => {
    open();
    const input = await screen.findByLabelText(/^Message de motivation/);
    const hint = () =>
      document.getElementById(input.getAttribute('aria-describedby') ?? '')?.textContent;
    expect(hint()).toContain('Encore 30 caractères au minimum.');
    fireEvent.change(input, { target: { value: MOTIVATION } });
    expect(hint()).toContain(`${2000 - MOTIVATION.length} caractères restants.`);
    await waitFor(
      () =>
        expect(screen.getAllByRole('status').map((s) => s.textContent)).toContain(
          `${2000 - MOTIVATION.length} caractères restants.`,
        ),
      { timeout: 2000 },
    );
  });

  it('envoie la candidature, affiche son état et donne le focus au message', async () => {
    const page = open(
      {},
      {
        [`POST ${APPLICATIONS}`]: () => {
          page.become([application()]);
          return application();
        },
      },
    );
    fireEvent.change(await screen.findByLabelText(/^Message de motivation/), {
      target: { value: MOTIVATION },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer ma candidature' }));
    const notice = await screen.findByText('Candidature envoyée. L’encadrant a été prévenu.');
    await waitFor(() => expect(document.activeElement?.contains(notice)).toBe(true));
    expect(await screen.findByText(/Vous avez déjà candidaté/)).toBeTruthy();
    expect(page.calls.find((call) => call.route === `POST ${APPLICATIONS}`)?.body).toEqual({
      subjectId: subject().id,
      motivation: MOTIVATION,
    });
  });

  it('affiche l’erreur de l’API sous le champ et y place le focus', async () => {
    open({}, { [`POST ${APPLICATIONS}`]: invalidFields({ motivation: 'Trop courte.' }) });
    await screen.findByLabelText(/^Message de motivation/);
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer ma candidature' }));
    expect(await screen.findByText('Trop courte.')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(field()));
  });

  it('affiche le refus de l’API quand l’état a changé', async () => {
    open({}, { [`POST ${APPLICATIONS}`]: apiFailure(409, 'X', 'Ce sujet est complet.') });
    await screen.findByLabelText(/^Message de motivation/);
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer ma candidature' }));
    expect(await screen.findByText('Ce sujet est complet.')).toBeTruthy();
  });

  it('retire une candidature en attente après confirmation', async () => {
    const route = `POST ${APPLICATIONS}/${application().id}/withdrawal`;
    const page = open(
      { applications: [application()] },
      {
        [route]: () => {
          page.become([application({ status: 'withdrawn' })]);
          return application({ status: 'withdrawn' });
        },
      },
    );
    fireEvent.click(await screen.findByRole('button', { name: /^Retirer la candidature à/ }));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Retirer la candidature' }),
    );
    expect(await screen.findByText('Candidature retirée.')).toBeTruthy();
    expect(await screen.findByText(/Vous avez retiré cette candidature/)).toBeTruthy();
    expect(page.calls.map((call) => call.route)).toContain(route);
  });
});
