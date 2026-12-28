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
import { AdminSubjectsPage } from './subjects-page';

vi.mock('../../api');

const submitted = subjectSummary({
  status: 'submitted',
  placesLeft: 2,
  applicationCount: 0,
  updatedAt: '2026-11-20T10:00:00Z',
});
const inReview = subjectSummary({
  ref: 'PFE-2027-015',
  title: 'Jumeau numérique d’un atelier',
  status: 'in-review',
  supervisor: unnamedTeacher,
  updatedAt: '2026-11-22T10:00:00Z',
});

beforeEach(() => {
  window.history.replaceState(null, '', '/pfe/administration/sujets');
  vi.mocked(api.listSubjectsForReview).mockResolvedValue(pageOf([submitted, inReview]));
});

async function rows(caption = 'Sujets à vérifier') {
  const table = await screen.findByRole('table', { name: caption });
  return within(table).getAllByRole('row').slice(1);
}

describe('sujets proposés (scolarité)', () => {
  it('ouvre l’onglet donné par l’adresse et y écrit l’onglet choisi', async () => {
    window.history.replaceState(null, '', '/pfe/administration/sujets?onglet=validated');
    render(<AdminSubjectsPage />);
    await rows('Sujets validés');
    expect(api.listSubjectsForReview).toHaveBeenCalledWith(
      expect.objectContaining({ tab: 'validated', page: 1 }),
    );
    const tabs = screen.getByRole('group', { name: 'Onglets de vérification' });
    expect(within(tabs).getByRole('button', { name: 'Validés' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    fireEvent.click(within(tabs).getByRole('button', { name: 'À modifier' }));
    expect(window.location.search).toBe('?onglet=changes-requested');
    fireEvent.click(within(tabs).getByRole('button', { name: 'À vérifier' }));
    expect(window.location.search).toBe('');
  });

  it('affiche le titre et les sujets à vérifier', async () => {
    render(<AdminSubjectsPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sujets proposés');

    const [first, second] = await rows();
    expect(first?.textContent).toContain('Détection d’anomalies dans les réseaux industriels');
    expect(first?.textContent).toContain('PFE-2027-014');
    expect(first?.textContent).toContain('Samia Belkacem');
    expect(first?.textContent).toContain('20/11/2026');
    expect(first?.textContent).toContain('Soumis');
    expect(
      within(first as HTMLElement)
        .getByRole('link', { name: 'Examiner le sujet PFE-2027-014' })
        .getAttribute('href'),
    ).toBe('/pfe/administration/sujets/PFE-2027-014');
    // Encadrant inconnu du référentiel : « — ».
    expect(second?.textContent).toContain('—');
    expect(second?.textContent).toContain('En vérification');
    expect(api.listSubjectsForReview).toHaveBeenCalledWith({
      tab: 'to-review',
      page: 1,
      pageSize: 25,
    });
    expect(screen.getByText('2 sujets')).toBeTruthy();
  });

  it('change d’onglet', async () => {
    render(<AdminSubjectsPage />);
    await rows();
    vi.mocked(api.listSubjectsForReview).mockResolvedValue(
      pageOf([subjectSummary({ placesLeft: 1, capacity: 2 })]),
    );
    const tab = screen.getByRole('button', { name: 'Validés' });
    fireEvent.click(tab);
    const [row] = await rows('Sujets validés');
    expect(row?.textContent).toContain('1 affecté sur 2');
    expect(within(row as HTMLElement).queryByRole('link', { name: /Examiner/ })).toBeNull();
    expect(tab.getAttribute('aria-pressed')).toBe('true');
    expect(api.listSubjectsForReview).toHaveBeenLastCalledWith({
      tab: 'validated',
      page: 1,
      pageSize: 25,
    });
  });

  it('passe à la page suivante', async () => {
    vi.mocked(api.listSubjectsForReview).mockResolvedValue(pageOf([submitted], 1, 2));
    render(<AdminSubjectsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Page suivante' }));
    await waitFor(() =>
      expect(api.listSubjectsForReview).toHaveBeenLastCalledWith({
        tab: 'to-review',
        page: 2,
        pageSize: 25,
      }),
    );
  });

  it('dit qu’aucun sujet n’attend de vérification', async () => {
    vi.mocked(api.listSubjectsForReview).mockResolvedValue(pageOf([]));
    render(<AdminSubjectsPage />);
    await screen.findByText(/Aucun sujet à vérifier/);
  });

  it('affiche l’erreur de l’API dans une alerte', async () => {
    vi.mocked(api.listSubjectsForReview).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Le service PFE est momentanément indisponible.'),
    );
    render(<AdminSubjectsPage />);
    await findAlert('error', 'Le service PFE est momentanément indisponible.');
  });

  it('liste les champs refusés de la requête (VALIDATION_FAILED)', async () => {
    vi.mocked(api.listSubjectsForReview).mockRejectedValue(
      validationError([{ path: 'query.tab', message: 'Onglet inconnu.' }]),
    );
    render(<AdminSubjectsPage />);
    const alert = await findAlert('error', 'La requête contient des champs invalides.');
    expect(alert.textContent).toContain('Onglet inconnu.');
  });
});
