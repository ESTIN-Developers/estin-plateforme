import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../../api';
import { apiError, findAlert, president, validationError } from '../../../testing/fixtures';
import { JuriesSection } from './juries-section';

vi.mock('../../../api');

const karim: api.Person = { id: 'ens-0010', firstName: 'Karim', lastName: 'Benali' };
const samir: api.Person = { id: 'ens-0007', firstName: 'Samir', lastName: 'Haddad' };
const unnamed = (id: string): api.Person => ({ id, firstName: null, lastName: null });

beforeEach(() => {
  vi.mocked(api.listJuryEligibility).mockResolvedValue({
    data: [
      { teacherId: 'ens-0007', teacher: samir, allowed: false },
      { teacherId: 'ens-0010', teacher: karim, allowed: true },
    ],
  });
  // Enseignants autorisés du référentiel (noms) ; ens-0007, retiré, n'y figure pas.
  vi.mocked(api.getDefenseAvailability).mockResolvedValue({
    slots: [],
    rooms: [],
    jurors: [president, karim],
    planning: { date: null, defenses: [] },
  });
  vi.mocked(api.setJuryEligibility).mockImplementation(async (teacherId, input) => ({
    teacherId,
    teacher: unnamed(teacherId),
    allowed: input.allowed,
  }));
});

async function rows() {
  const table = await screen.findByRole('table', { name: 'Décisions enregistrées' });
  return within(table).getAllByRole('row').slice(1);
}

describe('paramètres : jurys', () => {
  it('affiche les décisions enregistrées, avec les noms connus', async () => {
    render(<JuriesSection />);
    const [withdrawn, allowed] = await rows();
    // Retiré, il n'est plus parmi les jurés possibles : son nom vient de la décision.
    expect(withdrawn?.textContent).toContain('Samir Haddad');
    expect(withdrawn?.textContent).toContain('ens-0007');
    expect(withdrawn?.textContent).toContain('Non');
    expect(allowed?.textContent).toContain('Karim Benali');
    expect(allowed?.textContent).toContain('Oui');
    expect(
      within(allowed as HTMLElement).getByRole('button', {
        name: 'Retirer Karim Benali des jurys',
      }),
    ).toBeTruthy();
  });

  it('autorise de nouveau un enseignant retiré', async () => {
    render(<JuriesSection />);
    await rows();
    fireEvent.click(screen.getByRole('button', { name: 'Autoriser Samir Haddad aux jurys' }));
    const done = await findAlert('success', 'Samir Haddad est autorisé à siéger aux jurys.');
    // Focus sur la confirmation (N-2).
    await waitFor(() => expect(document.activeElement).toBe(done));
    expect(api.setJuryEligibility).toHaveBeenCalledWith('ens-0007', { allowed: true });
    await waitFor(() => expect(api.listJuryEligibility).toHaveBeenCalledTimes(2));
  });

  it('dit que le référentiel est injoignable (503) : rien n’est enregistré', async () => {
    vi.mocked(api.setJuryEligibility).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Service indisponible.'),
    );
    render(<JuriesSection />);
    await rows();
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Karim Benali des jurys' }));
    const alert = await findAlert('error', 'Le référentiel est injoignable');
    expect(alert.textContent).toContain('Réessayez');
    await waitFor(() => expect(document.activeElement).toBe(alert));
  });

  it('enregistre la décision pour un enseignant donné par son identifiant', async () => {
    render(<JuriesSection />);
    await rows();
    fireEvent.change(screen.getByLabelText(/^Enseignant/), { target: { value: ' ens-0020 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la décision' }));
    const done = await findAlert('success', 'ens-0020 est retiré des jurys.');
    await waitFor(() => expect(document.activeElement).toBe(done));
    expect(api.setJuryEligibility).toHaveBeenCalledWith('ens-0020', { allowed: false });
  });

  it('signale un identifiant vide sous son champ, sans appeler l’API', async () => {
    vi.mocked(api.setJuryEligibility).mockClear();
    render(<JuriesSection />);
    await rows();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la décision' }));
    await screen.findByText("Saisissez l'identifiant de l'enseignant (ens-NNNN).");
    expect(screen.getByLabelText(/^Enseignant/).getAttribute('aria-invalid')).toBe('true');
    expect(api.setJuryEligibility).not.toHaveBeenCalled();
  });

  it('place l’erreur de l’identifiant sous son champ (VALIDATION_FAILED)', async () => {
    vi.mocked(api.setJuryEligibility).mockRejectedValue(
      validationError([{ path: 'path.teacherId', message: 'Identifiant attendu : ens-NNNN.' }]),
    );
    render(<JuriesSection />);
    await rows();
    fireEvent.change(screen.getByLabelText(/^Enseignant/), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la décision' }));
    await screen.findByText('Identifiant attendu : ens-NNNN.');
    expect(screen.getByLabelText(/^Enseignant/).getAttribute('aria-invalid')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/^Enseignant/)));
  });

  it('garde les décisions si les noms sont indisponibles', async () => {
    vi.mocked(api.getDefenseAvailability).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Indisponible.'),
    );
    render(<JuriesSection />);
    const [, allowed] = await rows();
    expect(allowed?.textContent).toContain('ens-0010');
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
  });

  it('affiche l’erreur de l’API dans une alerte', async () => {
    vi.mocked(api.listJuryEligibility).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Le service PFE est momentanément indisponible.'),
    );
    render(<JuriesSection />);
    await findAlert('error', 'Le service PFE est momentanément indisponible.');
  });
});
