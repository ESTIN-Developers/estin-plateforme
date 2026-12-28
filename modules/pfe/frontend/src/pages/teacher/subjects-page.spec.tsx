import { render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import { apiError, campaign, findAlert, subjectSummary } from '../../testing/fixtures';
import { TeacherSubjectsPage } from './subjects-page';

vi.mock('../../api');

const validated = subjectSummary();
const draft = subjectSummary({
  ref: 'PFE-2027-015',
  title: null,
  domain: null,
  status: 'draft',
  placesLeft: 2,
  applicationCount: 0,
});
const toRevise = subjectSummary({
  ref: 'PFE-2027-016',
  title: 'Planification des gardes hospitalières',
  status: 'changes-requested',
  applicationCount: 0,
});

beforeEach(() => {
  vi.mocked(api.listMySubjects).mockResolvedValue({ data: [validated, draft, toRevise] });
  vi.mocked(api.getCurrentCampaign).mockResolvedValue(campaign());
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

async function rows() {
  const table = await screen.findByRole('table', { name: 'Mes sujets' });
  return within(table).getAllByRole('row').slice(1);
}

describe('sujets de l’enseignant', () => {
  it('affiche le titre et les sujets proposés', async () => {
    render(<TeacherSubjectsPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Mes sujets');

    const [first, second, third] = await rows();
    const link = within(first as HTMLElement).getByRole('link', {
      name: 'Détection d’anomalies dans les réseaux industriels',
    });
    expect(link.getAttribute('href')).toBe('/pfe/enseignant/sujets/PFE-2027-014');
    expect(first?.textContent).toContain('Validé');
    expect(first?.textContent).toContain('1 affecté sur 2');
    expect(
      within(first as HTMLElement)
        .getByRole('link', { name: '3 candidatures' })
        .getAttribute('href'),
    ).toBe('/pfe/enseignant/candidatures?sujet=PFE-2027-014');

    expect(second?.textContent).toContain('Sans titre');
    expect(second?.textContent).toContain('Brouillon');
    expect(
      within(second as HTMLElement)
        .getByRole('link', { name: 'Compléter et soumettre le sujet PFE-2027-015' })
        .getAttribute('href'),
    ).toBe('/pfe/enseignant/sujets/PFE-2027-015');
    expect(
      within(third as HTMLElement).getByRole('link', {
        name: 'Modifier le sujet PFE-2027-016',
      }),
    ).toBeTruthy();
  });

  it('propose un nouveau sujet tant que le maximum n’est pas atteint', async () => {
    render(<TeacherSubjectsPage />);
    await rows();
    expect(screen.getByRole('link', { name: 'Proposer un sujet' }).getAttribute('href')).toBe(
      '/pfe/enseignant/sujets/nouveau',
    );
    expect(screen.getByText('De 1 à 4 sujets par enseignant.', { exact: false })).toBeTruthy();
  });

  it('dit pourquoi aucun sujet ne peut plus être proposé', async () => {
    vi.mocked(api.getCurrentCampaign).mockResolvedValue(campaign({ maxSubjectsPerTeacher: 3 }));
    render(<TeacherSubjectsPage />);
    await rows();
    expect(screen.queryByRole('link', { name: 'Proposer un sujet' })).toBeNull();
    expect(screen.getByText('3 sujets sur 3, le maximum.')).toBeTruthy();
  });

  it('accorde le maximum au singulier : « 1 sujet sur 1 » (N-7)', async () => {
    vi.mocked(api.listMySubjects).mockResolvedValue({ data: [validated] });
    vi.mocked(api.getCurrentCampaign).mockResolvedValue(campaign({ maxSubjectsPerTeacher: 1 }));
    render(<TeacherSubjectsPage />);
    await rows();
    expect(screen.getByText('1 sujet sur 1, le maximum.')).toBeTruthy();
  });

  it('dit quand les propositions sont closes', async () => {
    vi.mocked(api.getCurrentCampaign).mockResolvedValue(campaign({ currentPhase: 'review' }));
    render(<TeacherSubjectsPage />);
    await rows();
    expect(screen.queryByRole('link', { name: 'Proposer un sujet' })).toBeNull();
    expect(screen.getByText('Propositions closes depuis le 30/11/2026.')).toBeTruthy();
  });

  it('propositions closes : la liste vide n’invite pas à soumettre plus tard', async () => {
    vi.mocked(api.getCurrentCampaign).mockResolvedValue(campaign({ currentPhase: 'review' }));
    vi.mocked(api.listMySubjects).mockResolvedValue({ data: [] });
    render(<TeacherSubjectsPage />);
    const table = await screen.findByRole('table', { name: 'Mes sujets' });
    expect(table.textContent).toContain(
      "Vous n'avez proposé aucun sujet. Les propositions sont closes depuis le 30/11/2026.",
    );
    expect(table.textContent).not.toContain('soumis plus tard');
  });

  it('affiche la liste même si la campagne est indisponible', async () => {
    vi.mocked(api.getCurrentCampaign).mockRejectedValue(
      apiError(404, 'RESOURCE_NOT_FOUND', 'Aucune campagne ouverte.'),
    );
    render(<TeacherSubjectsPage />);
    expect(await rows()).toHaveLength(3);
    expect(screen.getByRole('link', { name: 'Proposer un sujet' })).toBeTruthy();
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
  });

  it('confirme la soumission indiquée par l’adresse', async () => {
    window.history.replaceState(null, '', '/pfe/enseignant/sujets?soumis=PFE-2027-015');
    render(<TeacherSubjectsPage />);
    const alert = await findAlert('success', 'Le sujet PFE-2027-015 est transmis à la scolarité');
    // Arrivée sur la liste après l'enregistrement : le focus est sur la confirmation (N-2).
    await waitFor(() => expect(document.activeElement).toBe(alert));
  });

  it('confirme la suppression d’un brouillon indiquée par l’adresse', async () => {
    window.history.replaceState(null, '', '/pfe/enseignant/sujets?supprime=PFE-2027-015');
    render(<TeacherSubjectsPage />);
    await findAlert('success', 'Le brouillon PFE-2027-015 est supprimé');
  });

  it('invite à proposer un sujet quand la liste est vide', async () => {
    vi.mocked(api.listMySubjects).mockResolvedValue({ data: [] });
    render(<TeacherSubjectsPage />);
    const table = await screen.findByRole('table', { name: 'Mes sujets' });
    expect(table.textContent).toContain("Vous n'avez proposé aucun sujet.");
  });

  it('affiche l’erreur de l’API dans une alerte', async () => {
    vi.mocked(api.listMySubjects).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Le service PFE est momentanément indisponible.'),
    );
    render(<TeacherSubjectsPage />);
    await findAlert('error', 'Le service PFE est momentanément indisponible.');
  });
});
