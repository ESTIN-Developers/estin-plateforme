import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import { apiError, findAlert, projectSummary } from '../../testing/fixtures';
import { TeacherSupervisedPage } from './supervised-page';

vi.mock('../../api');

beforeEach(() => {
  vi.mocked(api.listSupervisedProjects).mockResolvedValue({
    data: [
      projectSummary(),
      projectSummary({
        id: 8,
        student: { id: 'etu-0044', firstName: null, lastName: null },
        missingDocuments: ['authorization', 'thesis', 'plagiarism-report'],
      }),
      projectSummary({
        id: 9,
        student: { id: 'etu-0045', firstName: 'Lina', lastName: 'Mansouri' },
        complete: true,
        missingDocuments: [],
        defenseRef: 'S-0412',
      }),
    ],
  });
});

describe('étudiants encadrés', () => {
  it('affiche le titre et les dossiers encadrés', async () => {
    render(<TeacherSupervisedPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Étudiants encadrés');

    const table = await screen.findByRole('table', { name: 'Étudiants encadrés' });
    const [first, second, third] = within(table).getAllByRole('row').slice(1);
    const link = within(first as HTMLElement).getByRole('link', { name: 'Yacine Haddad' });
    expect(link.getAttribute('href')).toBe('/pfe/enseignant/encadres/7');
    expect(first?.textContent).toContain('PFE-2027-014');
    expect(first?.textContent).toContain('Déposée');
    expect(first?.textContent).toContain('Mémoire final, Rapport de plagiat');
    expect(first?.textContent).toContain('Pas encore possible');

    // Nom inconnu du référentiel : « — », l'identifiant reste dans sa colonne et nomme le lien.
    const unnamed = within(second as HTMLElement).getByRole('link', { name: 'Dossier etu-0044' });
    expect(unnamed.textContent).toBe('—');
    expect(unnamed.getAttribute('href')).toBe('/pfe/enseignant/encadres/8');
    expect(second?.textContent).toContain('etu-0044');
    expect(second?.textContent).toContain('À déposer');

    expect(third?.textContent).toContain('Complet');
    expect(
      within(third as HTMLElement)
        .getByRole('link', { name: 'S-0412' })
        .getAttribute('href'),
    ).toBe('/pfe/enseignant/jurys/S-0412');
  });

  it('invite à consulter les candidatures sans étudiant encadré', async () => {
    vi.mocked(api.listSupervisedProjects).mockResolvedValue({ data: [] });
    render(<TeacherSupervisedPage />);
    const alert = await findAlert('info', "Aucun étudiant n'est encore affecté à vos sujets");
    expect(
      within(alert).getByRole('link', { name: 'Voir les candidatures' }).getAttribute('href'),
    ).toBe('/pfe/enseignant/candidatures');
  });

  it('affiche l’erreur de l’API dans une alerte', async () => {
    vi.mocked(api.listSupervisedProjects).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Le service PFE est momentanément indisponible.'),
    );
    render(<TeacherSupervisedPage />);
    await findAlert('error', 'Le service PFE est momentanément indisponible.');
  });
});
