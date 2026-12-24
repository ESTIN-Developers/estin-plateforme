import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import {
  apiError,
  findAlert,
  pageOf,
  subjectSummary,
  unnamedTeacher,
  validationError,
} from '../../testing/fixtures';
import { StudentSubjectsPage } from './subjects-page';

vi.mock('../../api');

beforeEach(() => {
  window.history.replaceState(null, '', '/pfe/etudiant/sujets');
  vi.mocked(api.listCatalogSubjects).mockResolvedValue(
    pageOf([
      subjectSummary(),
      subjectSummary({
        ref: 'PFE-2027-020',
        title: 'Jumeau numérique d’une chaîne de production',
        domain: 'Industrie 4.0',
        supervisor: unnamedTeacher,
        placesLeft: 0,
        status: 'closed',
      }),
    ]),
  );
  vi.mocked(api.listCatalogDomains).mockResolvedValue({ data: ['Industrie 4.0', 'Sécurité'] });
});

describe('catalogue des sujets (étudiant)', () => {
  it('affiche le titre et les sujets du catalogue', async () => {
    render(<StudentSubjectsPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sujets de PFE');

    const table = await screen.findByRole('table', { name: 'Catalogue des sujets' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    const link = within(rows[0] as HTMLElement).getByRole('link', {
      name: 'Détection d’anomalies dans les réseaux industriels',
    });
    expect(link.getAttribute('href')).toBe('/pfe/etudiant/sujets/PFE-2027-014');
    expect(rows[0]?.textContent).toContain('Samia Belkacem');
    expect(rows[0]?.textContent).toContain('1 sur 2');
    expect(rows[1]?.textContent).toContain('—');
    expect(rows[1]?.textContent).toContain('Complet');
  });

  it('reprend les filtres de l’adresse (lien du nombre de sujets avec une place libre)', async () => {
    window.history.replaceState(null, '', '/pfe/etudiant/sujets?places=libres&q=vision&domaine=IA');
    render(<StudentSubjectsPage />);
    await screen.findByRole('table', { name: 'Catalogue des sujets' });
    expect(api.listCatalogSubjects).toHaveBeenLastCalledWith(
      expect.objectContaining({ q: 'vision', domain: 'IA', availability: 'open', page: 1 }),
    );
    expect(
      (screen.getByLabelText('Seulement les sujets avec une place libre') as HTMLInputElement)
        .checked,
    ).toBe(true);
    expect((screen.getByLabelText('Rechercher') as HTMLInputElement).value).toBe('vision');
  });

  it('écrit les filtres appliqués dans l’adresse, et les efface avec la recherche', async () => {
    render(<StudentSubjectsPage />);
    await screen.findByRole('table', { name: 'Catalogue des sujets' });
    fireEvent.change(screen.getByLabelText('Rechercher'), { target: { value: ' vision ' } });
    fireEvent.click(screen.getByLabelText('Seulement les sujets avec une place libre'));
    fireEvent.click(screen.getByRole('button', { name: 'Rechercher' }));
    await waitFor(() => expect(window.location.search).toBe('?q=vision&places=libres'));
    expect(window.location.pathname).toBe('/pfe/etudiant/sujets');
    fireEvent.click(screen.getByRole('button', { name: 'Effacer la recherche' }));
    await waitFor(() => expect(window.location.search).toBe(''));
  });

  it('cherche avec les filtres choisis', async () => {
    render(<StudentSubjectsPage />);
    await screen.findByRole('table', { name: 'Catalogue des sujets' });

    fireEvent.change(screen.getByLabelText('Rechercher'), { target: { value: ' vision ' } });
    fireEvent.change(screen.getByLabelText('Domaine'), { target: { value: 'Sécurité' } });
    fireEvent.click(screen.getByLabelText('Seulement les sujets avec une place libre'));
    fireEvent.click(screen.getByRole('button', { name: 'Rechercher' }));

    await waitFor(() =>
      expect(api.listCatalogSubjects).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: 'vision', domain: 'Sécurité', availability: 'open', page: 1 }),
      ),
    );
  });

  it('affiche l’erreur de l’API dans une alerte', async () => {
    vi.mocked(api.listCatalogSubjects).mockRejectedValue(
      apiError(403, 'AUTH_FORBIDDEN', 'Cette page est réservée aux étudiants.'),
    );
    render(<StudentSubjectsPage />);
    await findAlert('error', 'Cette page est réservée aux étudiants.');
  });

  it('affiche sous le champ une erreur VALIDATION_FAILED de la recherche, le reste dans l’alerte', async () => {
    vi.mocked(api.listCatalogSubjects).mockRejectedValue(
      validationError([
        { path: 'query.q', message: 'La recherche fait au plus 100 caractères.' },
        { path: 'query.page', message: 'Le numéro de page doit être un entier positif.' },
      ]),
    );
    render(<StudentSubjectsPage />);
    const alert = await findAlert('error', 'Le numéro de page doit être un entier positif.');
    expect(alert.textContent).not.toContain('La recherche fait au plus 100 caractères.');
    expect(screen.getByText('La recherche fait au plus 100 caractères.')).toBeTruthy();
    expect(screen.getByLabelText('Rechercher').getAttribute('aria-invalid')).toBe('true');
  });
});
