import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openPage } from '../lib/paths';
import { fakeApi, invalidFields, signedIn, STUDENT, TEACHER } from '../testing/fake-api';
import { subject } from '../testing/subject';
import { EditSubjectPage } from './edit-subject-page';
import { NewSubjectPage } from './new-subject-page';

vi.mock('../lib/paths', async (original) => ({
  ...(await original<typeof import('../lib/paths')>()),
  openPage: vi.fn(),
}));

const fill = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => vi.mocked(openPage).mockClear());

describe('rédaction d’un sujet', () => {
  it('envoie le contenu au format du contrat puis ouvre le brouillon', async () => {
    const calls = fakeApi({ ...signedIn(TEACHER), 'POST /api/v1/pfe-stages/subjects': subject() });
    render(<NewSubjectPage />);
    await screen.findByLabelText(/^Titre/);
    fill(/^Titre/, 'Détection d’intrusions');
    fill(/^Description/, 'Une description assez longue pour passer.');
    fill(/^Technologies/, ' Python, ,Go ');
    fill(/^Nombre d’étudiants/, '2');
    fireEvent.click(screen.getByLabelText('Cybersécurité', { selector: 'input' }));
    press('Enregistrer le brouillon');
    await waitFor(() => expect(openPage).toHaveBeenCalledWith(`/sujets/${subject().id}`));
    expect(calls.at(-1)?.body).toEqual({
      title: 'Détection d’intrusions',
      domain: null,
      capacity: 2,
      specialties: ['cybersecurity'],
      description: 'Une description assez longue pour passer.',
      problem: '',
      objectives: '',
      technologies: ['Python', 'Go'],
      prerequisites: '',
      constraints: '',
    });
  });

  it('porte les erreurs de l’API sur les champs, garde la saisie et place le focus', async () => {
    fakeApi({
      ...signedIn(TEACHER),
      'POST /api/v1/pfe-stages/subjects': invalidFields({
        description: 'Saisissez au moins 20 caractères.',
        title: 'Saisissez au moins 5 caractères.',
      }),
    });
    render(<NewSubjectPage />);
    await screen.findByLabelText(/^Titre/);
    fill(/^Titre/, 'IA');
    press('Enregistrer le brouillon');
    await screen.findByText('Saisissez au moins 5 caractères.');
    expect(screen.getByText('Saisissez au moins 20 caractères.')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>(/^Titre/).value).toBe('IA');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/^Titre/)));
    expect(openPage).not.toHaveBeenCalled();
  });

  it('n’est pas ouverte à un étudiant', async () => {
    fakeApi(signedIn(STUDENT));
    render(<NewSubjectPage />);
    expect(await screen.findByText('Votre rôle ne donne pas accès à cette page.')).toBeTruthy();
    expect(screen.queryByLabelText(/^Titre/)).toBeNull();
  });
});

describe('modification d’un sujet', () => {
  const path = `/api/v1/pfe-stages/subjects/${subject().id}`;

  it('reprend le contenu et le remplace', async () => {
    const calls = fakeApi({
      ...signedIn(TEACHER),
      [`GET ${path}`]: subject({ technologies: ['Python', 'Go'] }),
      [`PUT ${path}`]: subject(),
    });
    render(<EditSubjectPage params={{ id: subject().id }} />);
    expect((await screen.findByLabelText<HTMLInputElement>(/^Technologies/)).value).toBe(
      'Python, Go',
    );
    press('Enregistrer les modifications');
    await waitFor(() => expect(openPage).toHaveBeenCalled());
    expect(calls.at(-1)).toMatchObject({
      route: `PUT ${path}`,
      body: { capacity: 2, domain: 'cybersecurity' },
    });
  });

  it.each([
    ['soumis', { status: 'submitted' as const }],
    ['d’un collègue', { supervisorId: 'ens-0009' }],
  ])('n’offre pas le formulaire pour un sujet %s', async (_case, changes) => {
    fakeApi({ ...signedIn(TEACHER), [`GET ${path}`]: subject(changes) });
    render(<EditSubjectPage params={{ id: subject().id }} />);
    expect(await screen.findByRole('link', { name: 'Voir le sujet' })).toBeTruthy();
    expect(screen.queryByLabelText(/^Titre/)).toBeNull();
  });
});
