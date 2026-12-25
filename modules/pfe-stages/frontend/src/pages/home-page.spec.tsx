import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { apiFailure, fakeApi, OFFICE, signedIn, STUDENT, TEACHER } from '../testing/fake-api';
import { subject } from '../testing/subject';
import { HomePage } from './home-page';

const API = 'GET /api/v1/pfe-stages';
const none = { items: [] };
const routes = (...paths: string[]) => Object.fromEntries(paths.map((path) => [API + path, none]));

const STUDENT_READS = routes('/applications', '/files', '/internships', '/defenses');
const TEACHER_READS = routes('/applications?status=pending', '/subjects', '/files', '/defenses');
const OFFICE_READS = routes('/subjects', '/internships?status=submitted', '/files', '/defenses');

describe('accueil du module', () => {
  it('étudiant : mène au choix d’un sujet', async () => {
    fakeApi({ ...signedIn(STUDENT), ...STUDENT_READS });
    render(<HomePage />);
    const link = await screen.findByRole('link', { name: 'Choisir un sujet' });
    expect(link.getAttribute('href')).toBe('/pfe-stages/sujets');
  });

  it('enseignant : ses tâches, puis ses avis non lus', async () => {
    fakeApi({
      ...signedIn(TEACHER, 2),
      ...TEACHER_READS,
      [`${API}/subjects`]: { items: [subject({ status: 'draft' })] },
    });
    render(<HomePage />);
    const tasks = await screen.findAllByRole('listitem');
    expect(tasks.map((task) => task.textContent)).toEqual([
      '1 brouillon de sujet à terminer. Voir mes sujets',
      '2 avis non lus. Lire mes avis',
    ]);
  });

  it('dit quand rien n’attend', async () => {
    fakeApi({ ...signedIn(OFFICE), ...OFFICE_READS });
    render(<HomePage />);
    expect(await screen.findByText('Rien n’attend une action de votre part.')).toBeTruthy();
  });

  it('dit l’échec d’une lecture au lieu d’une liste incomplète', async () => {
    fakeApi({
      ...signedIn(OFFICE),
      ...OFFICE_READS,
      [`${API}/files`]: apiFailure(503, 'SERVICE_UNAVAILABLE', 'Indisponible.'),
    });
    render(<HomePage />);
    expect(await screen.findByText('Indisponible.')).toBeTruthy();
    expect(screen.queryByText(/Rien n’attend/)).toBeNull();
  });
});
