import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import {
  activityEntry,
  apiError,
  findAlert,
  pageOf,
  staff,
  validationError,
} from '../../testing/fixtures';
import { AdminActivityLogPage } from './activity-log-page';

vi.mock('../../api');

beforeEach(() => {
  window.history.replaceState(null, '', '/pfe/administration/journal');
  vi.mocked(api.listActivityLog).mockResolvedValue(
    pageOf([
      activityEntry({ detail: 'Soumis pour vérification.' }),
      activityEntry({
        id: 2,
        category: 'defense',
        action: 'Soutenance programmée',
        at: '2026-12-01T14:30:00Z',
        person: null,
        target: 'S-0412',
      }),
    ]),
  );
  vi.mocked(api.exportActivityLog).mockResolvedValue(undefined);
});

async function rows() {
  const table = await screen.findByRole('table', { name: 'Opérations du journal' });
  return within(table).getAllByRole('row').slice(1);
}

describe('journal des opérations (scolarité)', () => {
  it('affiche le titre et les opérations, les plus récentes en premier', async () => {
    render(<AdminActivityLogPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Journal des opérations');
    const [first, second] = await rows();
    expect(first?.textContent).toContain('20/11/2026 à 11:00');
    expect(first?.textContent).toContain('Samia Belkacem');
    expect(first?.textContent).toContain('Sujets');
    expect(first?.textContent).toContain('Sujet soumis');
    expect(first?.textContent).toContain('PFE-2027-014');
    expect(first?.textContent).toContain('Soumis pour vérification.');
    // Opération automatique : « — ».
    expect(second?.textContent).toContain('—');
    expect(second?.textContent).toContain('Soutenances');
    expect(api.listActivityLog).toHaveBeenCalledWith({ page: 1, pageSize: 50 });
  });

  it('désigne par son identifiant un auteur que le référentiel ne nomme pas', async () => {
    vi.mocked(api.listActivityLog).mockResolvedValue(
      pageOf([
        activityEntry({ id: 3, action: 'Sujet validé', person: staff }),
        // Référentiel injoignable : l'identifiant seul.
        activityEntry({ id: 4, person: { id: 'ens-0099', firstName: null, lastName: null } }),
      ]),
    );
    render(<AdminActivityLogPage />);
    const authors = (await rows()).map((row) => within(row).getAllByRole('cell')[1]?.textContent);
    // Personnel de la scolarité, absent du référentiel : désigné comme tel.
    expect(authors).toEqual(['Scolarité (adm-0001)', 'ens-0099']);
  });

  it('ne coupe ni l’auteur ni les cotes de l’objet (UI-5)', async () => {
    vi.mocked(api.listActivityLog).mockResolvedValue(
      pageOf([
        activityEntry({
          id: 5,
          category: 'assignment',
          action: 'Candidature acceptée',
          person: staff,
          target: 'PFE-2027-002 · etu-0084',
        }),
      ]),
    );
    render(<AdminActivityLogPage />);
    const [row] = await rows();
    const unbroken = [...(row as HTMLElement).querySelectorAll('.nobr')].map((e) => e.textContent);
    expect(unbroken).toEqual(['adm-0001', 'PFE-2027-002', 'etu-0084']);
  });

  it('reprend les filtres de l’adresse et y écrit ceux qui sont appliqués', async () => {
    window.history.replaceState(
      null,
      '',
      '/pfe/administration/journal?q=PFE-2027-014&depuis=2026-12-01&type=defense',
    );
    render(<AdminActivityLogPage />);
    await rows();
    expect(api.listActivityLog).toHaveBeenLastCalledWith({
      q: 'PFE-2027-014',
      since: '2026-12-01',
      category: 'defense',
      page: 1,
      pageSize: 50,
    });
    expect((screen.getByLabelText('Rechercher') as HTMLInputElement).value).toBe('PFE-2027-014');
    fireEvent.click(screen.getByRole('button', { name: 'Toutes' }));
    expect(window.location.search).toBe('?q=PFE-2027-014&depuis=2026-12-01');
    fireEvent.click(screen.getByRole('button', { name: 'Effacer les filtres' }));
    expect(window.location.search).toBe('');
  });

  it('filtre par recherche, date et type d’opération', async () => {
    render(<AdminActivityLogPage />);
    await rows();
    fireEvent.change(screen.getByLabelText(/^Rechercher/), { target: { value: ' S-0412 ' } });
    fireEvent.change(screen.getByLabelText(/^Depuis le/), { target: { value: '2026-12-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Filtrer' }));
    await waitFor(() =>
      expect(api.listActivityLog).toHaveBeenLastCalledWith({
        q: 'S-0412',
        since: '2026-12-01',
        page: 1,
        pageSize: 50,
      }),
    );
    const type = screen.getByRole('button', { name: 'Soutenances' });
    fireEvent.click(type);
    await waitFor(() =>
      expect(api.listActivityLog).toHaveBeenLastCalledWith({
        q: 'S-0412',
        since: '2026-12-01',
        category: 'defense',
        page: 1,
        pageSize: 50,
      }),
    );
    expect(type.getAttribute('aria-pressed')).toBe('true');
  });

  it('place l’erreur de la date sous « Depuis le » (VALIDATION_FAILED sur query.since)', async () => {
    vi.mocked(api.listActivityLog).mockRejectedValue(
      validationError([
        { path: 'query.since', message: 'Date attendue au format AAAA-MM-JJ.' },
        { path: 'query.q', message: 'Recherche trop longue.' },
      ]),
    );
    render(<AdminActivityLogPage />);
    await screen.findByText('Date attendue au format AAAA-MM-JJ.');
    expect(screen.getByLabelText(/^Depuis le/).getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText(/^Rechercher/).getAttribute('aria-invalid')).toBe('true');
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
  });

  it('affiche l’erreur de l’API dans une alerte', async () => {
    vi.mocked(api.listActivityLog).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Le service PFE est momentanément indisponible.'),
    );
    render(<AdminActivityLogPage />);
    await findAlert('error', 'Le service PFE est momentanément indisponible.');
  });

  it('exporte le journal filtré en CSV', async () => {
    render(<AdminActivityLogPage />);
    await rows();
    fireEvent.change(screen.getByLabelText(/^Depuis le/), { target: { value: '2026-12-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Filtrer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Exporter en CSV' }));
    await waitFor(() =>
      expect(api.exportActivityLog).toHaveBeenCalledWith({ since: '2026-12-01' }),
    );
  });

  it('signale un export refusé, sous le champ concerné si la date est invalide', async () => {
    vi.mocked(api.exportActivityLog).mockRejectedValue(
      validationError([{ path: 'query.since', message: 'Date attendue au format AAAA-MM-JJ.' }]),
    );
    render(<AdminActivityLogPage />);
    await rows();
    fireEvent.click(screen.getByRole('button', { name: 'Exporter en CSV' }));
    await screen.findByText('Date attendue au format AAAA-MM-JJ.');
    expect(screen.getByLabelText(/^Depuis le/).getAttribute('aria-invalid')).toBe('true');
    // Focus sur le filtre en cause (N-2).
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/^Depuis le/)));
  });

  it('export refusé sans champ en cause : focus sur le message (N-2)', async () => {
    vi.mocked(api.exportActivityLog).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Export momentanément indisponible.'),
    );
    render(<AdminActivityLogPage />);
    await rows();
    fireEvent.click(screen.getByRole('button', { name: 'Exporter en CSV' }));
    const alert = await findAlert('error', 'Export momentanément indisponible.');
    await waitFor(() => expect(document.activeElement).toBe(alert));
  });

  it('passe à la page suivante', async () => {
    vi.mocked(api.listActivityLog).mockResolvedValue(pageOf([activityEntry()], 1, 3));
    render(<AdminActivityLogPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Page suivante' }));
    await waitFor(() =>
      expect(api.listActivityLog).toHaveBeenLastCalledWith({ page: 2, pageSize: 50 }),
    );
  });
});
