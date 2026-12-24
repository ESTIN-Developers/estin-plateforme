import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../../api';
import {
  apiError,
  findAlert,
  notificationSettings,
  validationError,
} from '../../../testing/fixtures';
import { NotificationSettingsSection } from './notification-settings-section';

vi.mock('../../../api');

beforeEach(() => {
  vi.mocked(api.getNotificationSettings).mockResolvedValue(
    notificationSettings(['DOSSIER_ARCHIVE']),
  );
});

const box = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

describe('paramètres : avis', () => {
  it('affiche les 13 événements réglables et leurs destinataires', async () => {
    render(<NotificationSettingsSection />);
    const table = await screen.findByRole('table', { name: 'Événements et destinataires' });
    expect(within(table).getAllByRole('checkbox')).toHaveLength(13);
    expect(box('Nouvelle candidature').checked).toBe(true);
    expect(box('Dossier archivé').checked).toBe(false);
    // Événements sans destinataire aujourd'hui (contrat) : réglage sans effet.
    for (const label of ['Sujet à vérifier', 'Dossier complet']) {
      expect(box(label).closest('tr')?.textContent).toContain("Aucun destinataire aujourd'hui");
    }
    expect(box('Nouvelle candidature').closest('tr')?.textContent).not.toContain(
      'Aucun destinataire',
    );
    // Le rappel de pièce manquante n'est pas réglable.
    expect(screen.queryByLabelText(/Rappel/)).toBeNull();
    expect(screen.getByText(/rappel de pièce manquante/)).toBeTruthy();
  });

  it('enregistre les réglages et affiche ceux renvoyés par l’API', async () => {
    vi.mocked(api.updateNotificationSettings).mockResolvedValue(
      notificationSettings(['CANDIDATURE_NOUVELLE', 'DOSSIER_ARCHIVE', 'RAPPORT_SUIVI']),
    );
    render(<NotificationSettingsSection />);
    await screen.findByRole('table', { name: 'Événements et destinataires' });
    fireEvent.click(box('Nouvelle candidature'));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les avis' }));

    const done = await findAlert('success', 'Les réglages des avis sont enregistrés.');
    // Focus sur la confirmation (N-2).
    await waitFor(() => expect(document.activeElement).toBe(done));
    expect(api.updateNotificationSettings).toHaveBeenCalledWith(
      notificationSettings(['CANDIDATURE_NOUVELLE', 'DOSSIER_ARCHIVE']),
    );
    expect(box('Nouvelle candidature').checked).toBe(false);
    expect(box('Suivi du rapport de soutenance').checked).toBe(false);
  });

  it('place l’erreur d’un événement sous sa case (VALIDATION_FAILED)', async () => {
    vi.mocked(api.updateNotificationSettings).mockRejectedValue(
      validationError([
        { path: 'events[1].enabled', message: 'Valeur booléenne attendue.' },
        { path: 'events', message: 'Au plus 13 événements.' },
      ]),
    );
    render(<NotificationSettingsSection />);
    await screen.findByRole('table', { name: 'Événements et destinataires' });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les avis' }));
    await screen.findByText('Valeur booléenne attendue.');
    expect(box('Nouvelle candidature').getAttribute('aria-invalid')).toBe('true');
    const alert = await findAlert('error', 'Au plus 13 événements.');
    expect(alert.textContent).not.toContain('Valeur booléenne attendue.');
    // Focus sur le premier champ invalide, avant le message (N-2).
    await waitFor(() => expect(document.activeElement).toBe(box('Nouvelle candidature')));
  });

  it('affiche l’erreur de l’API dans une alerte', async () => {
    vi.mocked(api.getNotificationSettings).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Le service PFE est momentanément indisponible.'),
    );
    render(<NotificationSettingsSection />);
    await findAlert('error', 'Le service PFE est momentanément indisponible.');
  });
});
