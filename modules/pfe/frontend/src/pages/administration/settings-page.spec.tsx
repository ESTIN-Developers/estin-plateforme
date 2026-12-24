import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import {
  apiError,
  campaign,
  defenseDay,
  findAlert,
  notificationSettings,
  roomAvailability,
} from '../../testing/fixtures';
import { AdminSettingsPage } from './settings-page';

vi.mock('../../api');

beforeEach(() => {
  vi.mocked(api.getCurrentCampaign).mockResolvedValue(campaign());
  vi.mocked(api.listDefenseSlots).mockResolvedValue({ data: [defenseDay()] });
  vi.mocked(api.listRoomsAvailability).mockResolvedValue({ data: [roomAvailability()] });
  vi.mocked(api.listJuryEligibility).mockResolvedValue({ data: [] });
  vi.mocked(api.getDefenseAvailability).mockResolvedValue({
    slots: [],
    rooms: [],
    jurors: [],
    planning: { date: null, defenses: [] },
  });
  vi.mocked(api.getNotificationSettings).mockResolvedValue(notificationSettings());
});

describe('paramètres de la campagne (scolarité)', () => {
  it('affiche le titre et une section par sujet, avec leurs liens', async () => {
    render(<AdminSettingsPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Paramètres de la campagne');
    const sections = screen
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent);
    expect(sections).toEqual(['Campagne', 'Plages de soutenance', 'Salles', 'Jurys', 'Avis']);
    const nav = screen.getByRole('navigation', { name: 'Sections de la page' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['#campagne', '#plages', '#salles', '#jurys', '#avis']);
    await screen.findByRole('table', { name: 'Jours de soutenance' });
    await screen.findByRole('table', { name: 'Salles ouvertes aux soutenances' });
    await screen.findByRole('table', { name: 'Événements et destinataires' });
  });

  it('affiche les autres sections quand l’une est indisponible', async () => {
    vi.mocked(api.getCurrentCampaign).mockRejectedValue(
      apiError(404, 'RESOURCE_NOT_FOUND', 'Aucune campagne en cours.'),
    );
    render(<AdminSettingsPage />);
    await findAlert('error', 'Aucune campagne en cours.');
    await screen.findByRole('table', { name: 'Jours de soutenance' });
    await screen.findByRole('table', { name: 'Décisions enregistrées' });
  });
});
