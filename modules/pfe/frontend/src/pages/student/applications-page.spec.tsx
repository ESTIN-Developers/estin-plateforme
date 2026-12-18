import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import {
  apiError,
  application,
  findAlert,
  subjectSummary,
  unnamedTeacher,
  validationError,
} from '../../testing/fixtures';
import { StudentApplicationsPage } from './applications-page';

vi.mock('../../api');

const pending = application();
const rejected = application({
  id: 12,
  status: 'rejected',
  rejectionReason: 'Le sujet demande une expérience en électronique.',
  subject: subjectSummary({
    ref: 'PFE-2027-020',
    title: 'Jumeau numérique',
    supervisor: unnamedTeacher,
  }),
});

beforeEach(() => {
  vi.mocked(api.listMyApplications).mockResolvedValue({ data: [pending, rejected] });
  vi.mocked(api.withdrawApplication).mockResolvedValue({ ...pending, status: 'withdrawn' });
});

async function confirmWithdrawal() {
  fireEvent.click(
    await screen.findByRole('button', { name: 'Retirer la candidature au sujet PFE-2027-014' }),
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Confirmer le retrait' }));
}

describe('candidatures de l’étudiant', () => {
  it('affiche le titre et les candidatures', async () => {
    render(<StudentApplicationsPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Mes candidatures');

    const table = await screen.findByRole('table', { name: 'Mes candidatures' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    const link = within(rows[0] as HTMLElement).getByRole('link', {
      name: 'Détection d’anomalies dans les réseaux industriels',
    });
    expect(link.getAttribute('href')).toBe('/pfe/etudiant/sujets/PFE-2027-014');
    expect(rows[0]?.textContent).toContain('Samia Belkacem');
    expect(rows[0]?.textContent).toContain('21/01/2027');
    expect(rows[0]?.textContent).toContain('En attente');
    expect(rows[1]?.textContent).toContain('—');
    expect(rows[1]?.textContent).toContain('Refusée');
    expect(rows[1]?.textContent).toContain('Le sujet demande une expérience en électronique.');
    expect(within(rows[1] as HTMLElement).queryByRole('button')).toBeNull();
    // Aucune action possible : sur un téléphone, pas de libellé « Action » sans valeur (N3-4).
    const action = (row: HTMLElement | undefined) =>
      row?.querySelector('td[data-label="Action"]')?.classList.contains('is-blank');
    expect(action(rows[0])).toBe(false);
    expect(action(rows[1])).toBe(true);
    // La cote après le titre ne se coupe pas (UI-5).
    expect(rows[0]?.querySelector('.nobr')?.textContent).toBe('PFE-2027-014');
    expect(rows[0]?.textContent).toContain('(PFE-2027-014)');
  });

  it('la cote du motif ne se coupe pas (M-1)', async () => {
    vi.mocked(api.listMyApplications).mockResolvedValue({
      data: [
        application({
          id: 13,
          status: 'withdrawn',
          rejectionReason: 'Affectation au sujet PFE-2027-002',
        }),
      ],
    });
    render(<StudentApplicationsPage />);
    const table = await screen.findByRole('table', { name: 'Mes candidatures' });
    const row = within(table).getAllByRole('row')[1] as HTMLElement;
    expect([...row.querySelectorAll('.nobr')].map((element) => element.textContent)).toEqual([
      'PFE-2027-014',
      'PFE-2027-002',
    ]);
    expect(row.textContent).toContain('Motif : Affectation au sujet PFE-2027-002');
  });

  it('aucune candidature : un texte neutre plutôt qu’un tableau vide', async () => {
    vi.mocked(api.listMyApplications).mockResolvedValue({ data: [] });
    render(<StudentApplicationsPage />);
    const notice = await findAlert('info', "Vous n'avez envoyé aucune candidature");
    expect(notice.textContent).toContain('réservées aux étudiants de dernière année (3CS)');
    expect(
      within(notice).getByRole('link', { name: 'Parcourir les sujets' }).getAttribute('href'),
    ).toBe('/pfe/etudiant/sujets');
    expect(screen.queryByRole('table', { name: 'Mes candidatures' })).toBeNull();
    // Un seul lien vers le catalogue : celui de l'avis (N-8).
    expect(screen.getAllByRole('link', { name: 'Parcourir les sujets' })).toHaveLength(1);
  });

  it('avec des candidatures : le lien vers le catalogue sous le tableau', async () => {
    render(<StudentApplicationsPage />);
    await screen.findByRole('table', { name: 'Mes candidatures' });
    expect(screen.getAllByRole('link', { name: 'Parcourir les sujets' })).toHaveLength(1);
  });

  it('retire une candidature après confirmation', async () => {
    render(<StudentApplicationsPage />);
    await confirmWithdrawal();

    const done = await findAlert('success', 'Votre candidature au sujet PFE-2027-014 est retirée.');
    // Le bouton « Confirmer le retrait » a disparu : focus sur la confirmation (N-2).
    await waitFor(() => expect(document.activeElement).toBe(done));
    expect(api.withdrawApplication).toHaveBeenCalledWith(11);
    await waitFor(() => expect(api.listMyApplications).toHaveBeenCalledTimes(2));
  });

  it('n’envoie rien si l’étudiant annule le retrait', async () => {
    render(<StudentApplicationsPage />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Retirer la candidature au sujet PFE-2027-014' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('button', { name: 'Confirmer le retrait' })).toBeNull();
    expect(api.withdrawApplication).not.toHaveBeenCalled();
  });

  it('affiche dans une alerte l’erreur de l’API au retrait', async () => {
    vi.mocked(api.withdrawApplication).mockRejectedValue(
      apiError(409, 'PFE_CAMPAIGN_CLOSED', 'Les candidatures sont closes.'),
    );
    render(<StudentApplicationsPage />);
    await confirmWithdrawal();
    const error = await findAlert('error', 'Les candidatures sont closes.');
    await waitFor(() => expect(document.activeElement).toBe(error));
  });

  it('affiche le détail d’une erreur VALIDATION_FAILED sans champ de formulaire', async () => {
    vi.mocked(api.withdrawApplication).mockRejectedValue(
      validationError([
        { path: 'path.applicationId', message: 'Identifiant de candidature invalide.' },
      ]),
    );
    render(<StudentApplicationsPage />);
    await confirmWithdrawal();
    await findAlert('error', 'Identifiant de candidature invalide.');
  });

  it('affiche l’erreur de chargement dans une alerte', async () => {
    vi.mocked(api.listMyApplications).mockRejectedValue(
      apiError(403, 'AUTH_FORBIDDEN', 'Cette page est réservée aux étudiants.'),
    );
    render(<StudentApplicationsPage />);
    await findAlert('error', 'Cette page est réservée aux étudiants.');
  });

  it('efface l’erreur d’un retrait quand le suivant aboutit', async () => {
    vi.mocked(api.withdrawApplication)
      .mockRejectedValueOnce(apiError(503, 'SERVICE_UNAVAILABLE', 'Le serveur est injoignable.'))
      .mockResolvedValue({ ...pending, status: 'withdrawn' });
    render(<StudentApplicationsPage />);
    await confirmWithdrawal();
    await findAlert('error', 'Le serveur est injoignable.');

    fireEvent.click(screen.getByRole('button', { name: 'Confirmer le retrait' }));
    await findAlert('success', 'Votre candidature au sujet PFE-2027-014 est retirée.');
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
  });

  it('efface l’erreur d’un retrait quand l’étudiant annule', async () => {
    vi.mocked(api.withdrawApplication).mockRejectedValue(
      apiError(409, 'PFE_CAMPAIGN_CLOSED', 'Les candidatures sont closes.'),
    );
    render(<StudentApplicationsPage />);
    await confirmWithdrawal();
    await findAlert('error', 'Les candidatures sont closes.');
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
  });
});
