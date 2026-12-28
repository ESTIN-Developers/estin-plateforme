import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../../api';
import { apiError, findAlert, roomAvailability, validationError } from '../../../testing/fixtures';
import { RoomsSection } from './rooms-section';

vi.mock('../../../api');

const closed = roomAvailability({
  roomId: 'sal-c102',
  label: 'Salle C102',
  capacity: 30,
  available: false,
  equipment: null,
  remark: 'En travaux',
});
const undeclared = roomAvailability({
  roomId: 'sal-x9',
  label: null,
  capacity: null,
  equipment: null,
});

beforeEach(() => {
  vi.mocked(api.listRoomsAvailability).mockResolvedValue({
    data: [roomAvailability(), closed, undeclared],
  });
  vi.mocked(api.setRoomAvailability).mockResolvedValue(roomAvailability({ available: false }));
});

async function rows() {
  const table = await screen.findByRole('table', { name: 'Salles ouvertes aux soutenances' });
  return within(table).getAllByRole('row').slice(1);
}

const field = (label: RegExp) => screen.getByLabelText(label) as HTMLInputElement;

describe('paramètres : salles', () => {
  it('affiche les salles du référentiel et leur ouverture aux soutenances', async () => {
    render(<RoomsSection />);
    const [open, shut, unknown] = await rows();
    expect(open?.textContent).toContain('Salle C101');
    expect(open?.textContent).toContain('sal-c101');
    expect(open?.textContent).toContain('40');
    expect(open?.textContent).toContain('Oui');
    expect(open?.textContent).toContain('Vidéoprojecteur');
    expect(shut?.textContent).toContain('Non');
    expect(shut?.textContent).toContain('En travaux');
    expect(unknown?.textContent).toContain('—');
    expect(unknown?.textContent).toContain('sal-x9');
  });

  it('ferme une salle avec une remarque', async () => {
    render(<RoomsSection />);
    await rows();
    fireEvent.click(screen.getByRole('button', { name: 'Modifier Salle C101' }));
    expect(field(/^Ouverte aux soutenances/).checked).toBe(true);
    fireEvent.click(field(/^Ouverte aux soutenances/));
    fireEvent.change(field(/^Remarque/), { target: { value: " En travaux jusqu'au 30 juin " } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la salle' }));

    const done = await findAlert('success', 'Salle C101 est fermée aux soutenances.');
    // Focus sur la confirmation (N-2).
    await waitFor(() => expect(document.activeElement).toBe(done));
    expect(api.setRoomAvailability).toHaveBeenCalledWith('sal-c101', {
      available: false,
      equipment: 'Vidéoprojecteur',
      remark: "En travaux jusqu'au 30 juin",
    });
    await waitFor(() => expect(api.listRoomsAvailability).toHaveBeenCalledTimes(2));
    expect(screen.queryByLabelText(/^Remarque/)).toBeNull();
  });

  it('dit que le référentiel est injoignable (503) : rien n’est enregistré', async () => {
    vi.mocked(api.setRoomAvailability).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Service indisponible.'),
    );
    render(<RoomsSection />);
    await rows();
    fireEvent.click(screen.getByRole('button', { name: 'Modifier Salle C101' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la salle' }));
    const alert = await findAlert('error', 'Le référentiel est injoignable');
    expect(alert.textContent).toContain('Réessayez');
    await waitFor(() => expect(document.activeElement).toBe(alert));
  });

  it('place les erreurs de la salle sous leurs champs (VALIDATION_FAILED)', async () => {
    vi.mocked(api.setRoomAvailability).mockRejectedValue(
      validationError([{ path: 'equipment', message: 'Au plus 200 caractères.' }]),
    );
    render(<RoomsSection />);
    await rows();
    fireEvent.click(screen.getByRole('button', { name: 'Modifier Salle C101' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la salle' }));
    await screen.findByText('Au plus 200 caractères.');
    expect(field(/^Équipement/).getAttribute('aria-invalid')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(field(/^Équipement/)));
    // L'API admet plusieurs lignes dans la remarque, pas dans l'équipement.
    expect(field(/^Remarque/).tagName).toBe('TEXTAREA');
    expect(field(/^Équipement/).tagName).toBe('INPUT');
  });

  it('repart des valeurs de la salle choisie quand on passe à une autre', async () => {
    render(<RoomsSection />);
    await rows();
    fireEvent.click(screen.getByRole('button', { name: 'Modifier Salle C101' }));
    fireEvent.change(field(/^Remarque/), { target: { value: 'Saisie pour C101' } });
    fireEvent.click(screen.getByRole('button', { name: 'Modifier Salle C102' }));
    expect(field(/^Remarque/).value).toBe('En travaux');
    expect(field(/^Ouverte aux soutenances/).checked).toBe(false);
  });

  it('affiche l’erreur de l’API dans une alerte', async () => {
    vi.mocked(api.listRoomsAvailability).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Le service PFE est momentanément indisponible.'),
    );
    render(<RoomsSection />);
    await findAlert('error', 'Le service PFE est momentanément indisponible.');
  });
});
