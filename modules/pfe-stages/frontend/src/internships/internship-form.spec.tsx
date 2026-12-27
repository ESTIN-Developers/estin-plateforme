import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openPage } from '../lib/paths';
import type { Session } from '../lib/session';
import {
  apiFailure,
  fakeApi,
  invalidFields,
  signedIn,
  STUDENT,
  TEACHER,
} from '../testing/fake-api';
import { assignment } from '../testing/application';
import { internship } from '../testing/internship';
import { EditInternshipPage } from './edit-internship-page';
import { NewInternshipPage } from './new-internship-page';

vi.mock('../lib/paths', async (original) => ({
  ...(await original<typeof import('../lib/paths')>()),
  openPage: vi.fn(),
}));

const API = '/api/v1/pfe-stages';
const PATH = `${API}/internships/${internship().id}`;

const fill = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const ready = () => screen.findByLabelText(/^Nom de l’organisme/);

function declare(routes: Record<string, unknown> = {}, session: Session = STUDENT) {
  const calls = fakeApi({
    ...signedIn(session),
    [`GET ${API}/assignments`]: { items: [assignment()] },
    [`GET ${API}/internships`]: { items: [] },
    ...routes,
  });
  render(<NewInternshipPage />);
  return calls;
}

beforeEach(() => vi.mocked(openPage).mockClear());

describe('déclaration d’un stage', () => {
  it('reprend le PFE et envoie la déclaration au format du contrat', async () => {
    const calls = declare({ [`POST ${API}/internships`]: internship() });
    await ready();
    expect(screen.getByText('Détection d’intrusions')).toBeTruthy();
    fill(/^Nom de l’organisme/, 'Soummam Logistique');
    fill(/^Adresse/, 'Port de Béjaïa');
    fill(/^Représenté par/, 'Nadia Ouali');
    fill(/^Nom et prénom du co-encadrant/, 'Karim Haddad');
    fill(/^E-mail du co-encadrant/, 'k.haddad@organisme.example');
    fill(/^Thème du stage/, 'Prévision de la demande');
    fill(/^Programme de travail/, 'Collecte des données puis modèle de prévision.');
    fireEvent.click(screen.getByLabelText('Le rapport de stage est confidentiel'));
    fill(/^Date de début/, '2027-02-01');
    fill(/^Date de fin/, '2027-05-31');
    press('Envoyer la déclaration');
    await waitFor(() => expect(openPage).toHaveBeenCalledWith(`/stages/${internship().id}`));
    expect(calls.at(-1)?.body).toEqual({
      organizationName: 'Soummam Logistique',
      organizationAddress: 'Port de Béjaïa',
      organizationCountry: 'DZ',
      representativeName: 'Nadia Ouali',
      organizationPhone: '',
      organizationEmail: '',
      coSupervisorName: 'Karim Haddad',
      coSupervisorPosition: '',
      coSupervisorEmail: 'k.haddad@organisme.example',
      coSupervisorPhone: '',
      topic: 'Prévision de la demande',
      workProgram: 'Collecte des données puis modèle de prévision.',
      startsOn: '2027-02-01',
      endsOn: '2027-05-31',
      confidentialReport: true,
    });
  });

  it('dit près des dates que le stage dure de quatre à six mois', async () => {
    declare();
    await ready();
    const start = screen.getByLabelText(/^Date de début/);
    const hint = document.getElementById(start.getAttribute('aria-describedby') ?? '');
    expect(hint?.textContent).toMatch(/de quatre à six mois/);
  });

  it('prévient qu’un stage à l’étranger demande un accord de partenariat', async () => {
    declare();
    await ready();
    expect(screen.queryByText(/Stage à l’étranger/)).toBeNull();
    fill(/^Pays/, 'FR');
    expect(screen.getByText(/Stage à l’étranger/)).toBeTruthy();
  });

  it('porte les erreurs de l’API sur les champs, garde la saisie et place le focus', async () => {
    declare({
      [`POST ${API}/internships`]: invalidFields({
        organizationName: 'Ce champ est obligatoire.',
        endsOn: 'Le stage dure au moins 4 mois : choisissez une fin plus tardive.',
      }),
    });
    await ready();
    fill(/^Date de fin/, '2027-02-15');
    press('Envoyer la déclaration');
    expect(await screen.findByText(/choisissez une fin plus tardive/)).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>(/^Date de fin/).value).toBe('2027-02-15');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText(/^Nom de l’organisme/)),
    );
    expect(openPage).not.toHaveBeenCalled();
  });

  it('affiche le message de l’API quand elle refuse la déclaration', async () => {
    declare({
      [`POST ${API}/internships`]: apiFailure(
        409,
        'PFE_STAGES_INTERNSHIP_ALREADY_DECLARED',
        'Votre PFE a déjà un stage en attente ou validé.',
      ),
    });
    await ready();
    press('Envoyer la déclaration');
    expect(await screen.findByText('Votre PFE a déjà un stage en attente ou validé.')).toBeTruthy();
    expect(openPage).not.toHaveBeenCalled();
  });

  it.each([
    ['sans affectation', [], [], /une fois que vous êtes affecté/],
    ['avec une déclaration en cours', [assignment()], [internship()], /attend déjà la décision/],
  ])('n’offre pas le formulaire %s', async (_case, assigned, declared, why) => {
    declare({
      [`GET ${API}/assignments`]: { items: assigned },
      [`GET ${API}/internships`]: { items: declared },
    });
    expect(await screen.findByText(why)).toBeTruthy();
    expect(screen.queryByLabelText(/^Nom de l’organisme/)).toBeNull();
  });

  it('n’est pas ouverte à un enseignant', async () => {
    declare({}, TEACHER);
    expect(await screen.findByText('Votre rôle ne donne pas accès à cette page.')).toBeTruthy();
  });
});

describe('correction d’une déclaration', () => {
  function edit(routes: Record<string, unknown>) {
    const calls = fakeApi({ ...signedIn(STUDENT), ...routes });
    render(<EditInternshipPage params={{ id: internship().id }} />);
    return calls;
  }

  it('reprend la déclaration et ne renvoie que les champs acceptés', async () => {
    const calls = edit({ [`GET ${PATH}`]: internship(), [`PUT ${PATH}`]: internship() });
    await ready();
    expect(screen.getByLabelText<HTMLInputElement>(/^Date de fin/).value).toBe('2027-05-31');
    fill(/^Nom de l’organisme/, 'Sonatrach');
    press('Enregistrer les modifications');
    await waitFor(() => expect(openPage).toHaveBeenCalledWith(`/stages/${internship().id}`));
    const body = calls.at(-1)?.body as Record<string, unknown>;
    expect(body['organizationName']).toBe('Sonatrach');
    expect(Object.keys(body)).toHaveLength(15);
  });

  it.each([
    ['décidée', { status: 'approved' as const }],
    ['retirée', { status: 'withdrawn' as const }],
    ['d’un autre étudiant', { studentId: 'etu-0001' }],
  ])('n’ouvre pas le formulaire d’une déclaration %s', async (_case, changes) => {
    edit({ [`GET ${PATH}`]: internship(changes) });
    expect(await screen.findByText(/Seul son auteur corrige/)).toBeTruthy();
    expect(screen.queryByLabelText(/^Nom de l’organisme/)).toBeNull();
  });
});
