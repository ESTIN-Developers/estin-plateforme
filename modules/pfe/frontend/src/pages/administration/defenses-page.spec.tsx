import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import { navigateTo } from '../../navigation';
import {
  apiError,
  defense,
  defenseDay,
  findAlert,
  findFieldError,
  validationError,
} from '../../testing/fixtures';
import { AdminDefensesPage } from './defenses-page';

vi.mock('../../api');
vi.mock('../../navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../navigation')>()),
  navigateTo: vi.fn(),
}));

const morning = defense({
  start: '2027-06-15T08:00:00Z',
  end: '2027-06-15T09:00:00Z',
});
const unnamed = defense({
  ref: 'S-0413',
  status: 'report-filed',
  student: { id: 'etu-0044', firstName: null, lastName: null },
  start: '2027-06-15T09:00:00Z',
  end: '2027-06-15T10:00:00Z',
});

beforeEach(() => {
  vi.mocked(api.listDefenses).mockResolvedValue({
    date: '2027-06-15',
    defenses: [morning, unnamed],
  });
  vi.mocked(api.listDefenseSlots).mockResolvedValue({
    data: [defenseDay(), defenseDay({ date: '2027-06-16', slots: [], freeTimeSlots: [] })],
  });
  vi.mocked(navigateTo).mockReset();
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

async function rows() {
  const table = await screen.findByRole('table', { name: 'Soutenances du 15/06/2027' });
  return within(table).getAllByRole('row').slice(1);
}

describe('planning des soutenances (scolarité)', () => {
  it('affiche le titre et le planning du prochain jour de soutenances', async () => {
    render(<AdminDefensesPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Soutenances par jour');
    const [first, second] = await rows();
    // Heures de l'établissement (Africa/Algiers, UTC+1).
    expect(first?.textContent).toContain('09:00 – 10:00');
    expect(first?.textContent).toContain('Salle C101');
    expect(first?.textContent).toContain('Yacine Haddad');
    expect(first?.textContent).toContain('PFE-2027-014');
    expect(first?.textContent).toContain('Nadia Ouali (président)');
    expect(first?.textContent).toContain('Programmée');
    expect(
      within(first as HTMLElement)
        .getByRole('link', { name: 'Ouvrir la soutenance S-0412' })
        .getAttribute('href'),
    ).toBe('/pfe/administration/soutenances/S-0412');
    expect(second?.textContent).toContain('—');
    expect(second?.textContent).toContain('Rapport déposé');
    expect(api.listDefenses).toHaveBeenCalledWith({});
  });

  it('affiche le jour donné par l’adresse et la confirmation d’une annulation', async () => {
    window.history.replaceState(
      null,
      '',
      '/pfe/administration/soutenances?date=2027-06-15&annulee=S-0300',
    );
    render(<AdminDefensesPage />);
    await rows();
    expect(api.listDefenses).toHaveBeenCalledWith({ date: '2027-06-15' });
    expect(api.listDefenses).toHaveBeenCalledTimes(1);
    await findAlert('success', 'La soutenance S-0300 est annulée');
  });

  it('donne le focus à la confirmation d’une annulation (N-2)', async () => {
    window.history.replaceState(null, '', '/pfe/administration/soutenances?annulee=S-0300');
    render(<AdminDefensesPage />);
    const alert = await findAlert('success', 'La soutenance S-0300 est annulée');
    await waitFor(() => expect(document.activeElement).toBe(alert));
    // Le planning chargé ensuite ne la lui reprend pas.
    await rows();
    expect(document.activeElement).toBe(alert);
  });

  it('change de jour par le champ et par les jours de soutenances', async () => {
    render(<AdminDefensesPage />);
    await rows();
    fireEvent.change(screen.getByLabelText(/^Jour/), { target: { value: '2027-06-17' } });
    fireEvent.click(screen.getByRole('button', { name: 'Afficher' }));
    await waitFor(() => expect(api.listDefenses).toHaveBeenLastCalledWith({ date: '2027-06-17' }));

    const days = screen.getByRole('group', { name: 'Dates des soutenances' });
    fireEvent.click(within(days).getByRole('button', { name: '16/06/2027' }));
    await waitFor(() => expect(api.listDefenses).toHaveBeenLastCalledWith({ date: '2027-06-16' }));
    expect((screen.getByLabelText(/^Jour/) as HTMLInputElement).value).toBe('2027-06-16');
  });

  it('place l’erreur du jour sous son champ (VALIDATION_FAILED sur query.date)', async () => {
    vi.mocked(api.listDefenses).mockRejectedValue(
      validationError([{ path: 'query.date', message: 'Date attendue au format AAAA-MM-JJ.' }]),
    );
    render(<AdminDefensesPage />);
    await screen.findByText('Date attendue au format AAAA-MM-JJ.');
    expect(screen.getByLabelText(/^Jour/).getAttribute('aria-invalid')).toBe('true');
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
  });

  it('affiche l’erreur de l’API dans une alerte', async () => {
    vi.mocked(api.listDefenses).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Le service PFE est momentanément indisponible.'),
    );
    render(<AdminDefensesPage />);
    await findAlert('error', 'Le service PFE est momentanément indisponible.');
  });

  it('dit qu’aucune soutenance n’est programmée ce jour-là', async () => {
    vi.mocked(api.listDefenses).mockResolvedValue({ date: '2027-06-15', defenses: [] });
    render(<AdminDefensesPage />);
    await screen.findByText(/Aucune soutenance ce jour-là/);
  });

  it('ouvre une soutenance par sa cote (campagne précédente comprise)', async () => {
    render(<AdminDefensesPage />);
    await rows();
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir la soutenance' }));
    await findFieldError('Saisissez la cote de la soutenance, par exemple S-0412.');
    fireEvent.change(screen.getByLabelText(/^Cote de la soutenance/), {
      target: { value: ' S-0300 ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir la soutenance' }));
    expect(navigateTo).toHaveBeenCalledWith('/pfe/administration/soutenances/S-0300');
  });
});
