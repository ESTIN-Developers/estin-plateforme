import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { apiFailure, fakeApi, OFFICE, signedIn, STUDENT, TEACHER } from '../testing/fake-api';
import { completeFile, pfeFile } from '../testing/pfe';
import { FileListPage } from './file-list-page';

const LIST = 'GET /api/v1/pfe-stages/files';

const files = {
  items: [
    pfeFile({ id: 'a', studentId: 'etu-0001', missingDocuments: ['plagiarism_report'] }),
    completeFile({ id: 'b', studentId: 'etu-0002' }),
    completeFile({ id: 'c', studentId: 'etu-0003', defenseId: 'd1' }),
  ],
};

const links = () =>
  within(screen.getByRole('table'))
    .queryAllByRole('link')
    .map((link) => link.getAttribute('href'));

describe('liste des dossiers selon le rôle', () => {
  it('étudiant : ouvre directement son dossier', async () => {
    fakeApi({ ...signedIn(STUDENT), [LIST]: { items: [pfeFile()] } });
    render(<FileListPage />);
    expect(await screen.findByRole('heading', { name: 'Mémoire final' })).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('étudiant sans affectation : le dit', async () => {
    fakeApi({ ...signedIn(STUDENT), [LIST]: { items: [] } });
    render(<FileListPage />);
    expect(await screen.findByText(/Vous n’avez pas encore de dossier/)).toBeTruthy();
  });

  it('enseignant : ses étudiants, les pièces manquantes, sans programmation', async () => {
    fakeApi({ ...signedIn(TEACHER), [LIST]: files });
    render(<FileListPage />);
    await screen.findByRole('table');
    expect(screen.getByText('Incomplet : rapport de plagiat manquant')).toBeTruthy();
    expect(links()).toEqual([
      '/pfe-stages/dossiers/a',
      '/pfe-stages/dossiers/b',
      '/pfe-stages/dossiers/c',
    ]);
  });

  it('scolarité : filtre complet ou incomplet, et programme un dossier complet', async () => {
    fakeApi({ ...signedIn(OFFICE), [LIST]: files });
    render(<FileListPage />);
    await screen.findByRole('table');
    expect(screen.getByRole('option', { name: 'Complets (2)' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Afficher'), { target: { value: 'complete' } });
    expect(links()).toEqual([
      '/pfe-stages/dossiers/b',
      '/pfe-stages/soutenances/programmer/b',
      '/pfe-stages/dossiers/c',
      '/pfe-stages/soutenances/d1',
    ]);
    fireEvent.change(screen.getByLabelText('Afficher'), { target: { value: 'incomplete' } });
    expect(links()).toEqual(['/pfe-stages/dossiers/a']);
    expect(screen.getByRole('table').textContent).toContain('Dossier incomplet');
  });

  it('dit l’échec et propose de réessayer', async () => {
    let answer: unknown = apiFailure(503, 'SERVICE_UNAVAILABLE', 'Service indisponible.');
    fakeApi({ ...signedIn(OFFICE), [LIST]: () => answer });
    render(<FileListPage />);
    await screen.findByText('Service indisponible.');
    answer = { items: [] };
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText(/Aucun dossier cette année/)).toBeTruthy();
  });
});
