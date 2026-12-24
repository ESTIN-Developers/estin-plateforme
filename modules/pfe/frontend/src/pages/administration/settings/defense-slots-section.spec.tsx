import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../../api';
import { apiError, defenseDay, findAlert, validationError } from '../../../testing/fixtures';
import { DefenseSlotsSection } from './defense-slots-section';

vi.mock('../../../api');

beforeEach(() => {
  vi.mocked(api.listDefenseSlots).mockResolvedValue({ data: [defenseDay()] });
  vi.mocked(api.createDefenseSlot).mockResolvedValue({
    id: 22,
    date: '2027-06-17',
    start: '13:00',
    end: '16:00',
  });
  vi.mocked(api.deleteDefenseSlot).mockResolvedValue(undefined);
});

async function rows() {
  const table = await screen.findByRole('table', { name: 'Jours de soutenance' });
  return within(table).getAllByRole('row').slice(1);
}

describe('paramètres : plages de soutenance', () => {
  it('affiche les jours, leurs plages et leurs créneaux libres', async () => {
    render(<DefenseSlotsSection />);
    const [day] = await rows();
    expect(day?.textContent).toContain('15/06/2027');
    expect(day?.textContent).toContain('08:30 – 12:00');
    expect(day?.textContent).toContain('1 soutenance');
    expect(day?.textContent).toContain('2 sur 3');
    expect(api.listDefenseSlots).toHaveBeenCalledWith();
  });

  it('ouvre une plage', async () => {
    render(<DefenseSlotsSection />);
    await rows();
    fireEvent.change(screen.getByLabelText(/^Jour/), { target: { value: '2027-06-17' } });
    fireEvent.change(screen.getByLabelText(/^De/), { target: { value: '13:00' } });
    fireEvent.change(screen.getByLabelText(/^À/), { target: { value: '16:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter la plage' }));
    const done = await findAlert('success', 'La plage du 17/06/2027 de 13:00 à 16:00 est ouverte.');
    // Focus sur la confirmation (N-2).
    await waitFor(() => expect(document.activeElement).toBe(done));
    expect(api.createDefenseSlot).toHaveBeenCalledWith({
      date: '2027-06-17',
      start: '13:00',
      end: '16:00',
    });
    await waitFor(() => expect(api.listDefenseSlots).toHaveBeenCalledTimes(2));
  });

  it('place les erreurs de la plage sous leurs champs (VALIDATION_FAILED)', async () => {
    vi.mocked(api.createDefenseSlot).mockRejectedValue(
      validationError([{ path: 'end', message: 'La fin suit le début.' }]),
    );
    render(<DefenseSlotsSection />);
    await rows();
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter la plage' }));
    await screen.findByText('La fin suit le début.');
    expect(screen.getByLabelText(/^À/).getAttribute('aria-invalid')).toBe('true');
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
    // Focus sur le champ invalide (N-2).
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/^À/)));
  });

  it('place sous le jour l’erreur d’une plage passée, et ne propose pas de jour passé', async () => {
    vi.mocked(api.createDefenseSlot).mockRejectedValue(
      validationError([
        {
          path: 'date',
          message: 'La plage doit être aujourd’hui ou à une date à venir.',
        },
      ]),
    );
    render(<DefenseSlotsSection />);
    await rows();
    const day = screen.getByLabelText(/^Jour/) as HTMLInputElement;
    // Aujourd'hui, jour de l'établissement (AAAA-MM-JJ).
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers' }).format(
      new Date(),
    );
    expect(day.min).toBe(today);
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter la plage' }));
    await screen.findByText('La plage doit être aujourd’hui ou à une date à venir.');
    expect(day.getAttribute('aria-invalid')).toBe('true');
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
  });

  it('affiche le refus d’une plage qui en chevauche une autre', async () => {
    vi.mocked(api.createDefenseSlot).mockRejectedValue(
      apiError(409, 'RESOURCE_CONFLICT', 'La plage chevauche une autre plage du même jour.'),
    );
    render(<DefenseSlotsSection />);
    await rows();
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter la plage' }));
    const refused = await findAlert('error', 'La plage chevauche une autre plage du même jour.');
    await waitFor(() => expect(document.activeElement).toBe(refused));
  });

  it('supprime une plage après confirmation', async () => {
    render(<DefenseSlotsSection />);
    await rows();
    fireEvent.click(
      screen.getByRole('button', { name: 'Supprimer la plage du 15/06/2027 de 08:30 à 12:00' }),
    );
    await findAlert('warning', 'Supprimer la plage du 15/06/2027 de 08:30 à 12:00\u202f?');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer la suppression' }));
    const deleted = await findAlert(
      'success',
      'La plage du 15/06/2027 de 08:30 à 12:00 est supprimée.',
    );
    await waitFor(() => expect(document.activeElement).toBe(deleted));
    expect(api.deleteDefenseSlot).toHaveBeenCalledWith(21);
  });

  it('affiche le refus de la suppression (soutenance dans la plage)', async () => {
    vi.mocked(api.deleteDefenseSlot).mockRejectedValue(
      apiError(409, 'RESOURCE_CONFLICT', 'Une soutenance est programmée dans cette plage.'),
    );
    render(<DefenseSlotsSection />);
    await rows();
    fireEvent.click(
      screen.getByRole('button', { name: 'Supprimer la plage du 15/06/2027 de 08:30 à 12:00' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer la suppression' }));
    const refused = await findAlert('error', 'Une soutenance est programmée dans cette plage.');
    await waitFor(() => expect(document.activeElement).toBe(refused));
  });

  it('affiche l’erreur de l’API dans une alerte', async () => {
    vi.mocked(api.listDefenseSlots).mockRejectedValue(
      apiError(404, 'RESOURCE_NOT_FOUND', 'Aucune campagne en cours.'),
    );
    render(<DefenseSlotsSection />);
    await findAlert('error', 'Aucune campagne en cours.');
  });
});
