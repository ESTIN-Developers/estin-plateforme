import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../../api';
import { apiError, campaign, findAlert, validationError } from '../../../testing/fixtures';
import { CampaignSection } from './campaign-section';

vi.mock('../../../api');

beforeEach(() => {
  vi.mocked(api.getCurrentCampaign).mockResolvedValue(campaign());
});

const value = (label: RegExp) => (screen.getByLabelText(label) as HTMLInputElement).value;

describe('paramètres : campagne', () => {
  it('affiche le calendrier et les règles de la campagne en cours', async () => {
    render(<CampaignSection />);
    await screen.findByText(/Campagne 2026-2027/);
    expect(value(/^Fin des propositions de sujets/)).toBe('2026-11-30');
    expect(value(/^Clôture des candidatures/)).toBe('2027-02-05');
    expect(value(/^Candidatures en attente par étudiant/)).toBe('3');
    expect(value(/^Durée d'une soutenance/)).toBe('60');
    expect(
      (screen.getByLabelText(/^Autoriser l'étudiant à remplacer/) as HTMLInputElement).checked,
    ).toBe(true);
  });

  it('enregistre la campagne et affiche les valeurs renvoyées par l’API', async () => {
    vi.mocked(api.updateCurrentCampaign).mockResolvedValue(
      campaign({ maxApplicationsPerStudent: 4, documentReplacementAllowed: false }),
    );
    render(<CampaignSection />);
    await screen.findByText(/Campagne 2026-2027/);
    fireEvent.change(screen.getByLabelText(/^Candidatures en attente par étudiant/), {
      target: { value: '4' },
    });
    fireEvent.click(screen.getByLabelText(/^Autoriser l'étudiant à remplacer/));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la campagne' }));

    const done = await findAlert('success', 'Les paramètres de la campagne sont enregistrés.');
    // Focus sur la confirmation (N-2).
    await waitFor(() => expect(document.activeElement).toBe(done));
    expect(api.updateCurrentCampaign).toHaveBeenCalledWith({
      proposalsDeadline: '2026-11-30',
      subjectsPublication: '2027-01-10',
      applicationsOpening: '2027-01-15',
      applicationsClosing: '2027-02-05',
      maxApplicationsPerStudent: 4,
      minSubjectsPerTeacher: 1,
      maxSubjectsPerTeacher: 4,
      maxStudentsPerSubject: 2,
      defenseDurationMinutes: 60,
      maxThesisSizeMb: 20,
      maxDocumentSizeMb: 10,
      documentReplacementAllowed: false,
    });
    expect(value(/^Candidatures en attente par étudiant/)).toBe('4');
    expect(
      (screen.getByLabelText(/^Autoriser l'étudiant à remplacer/) as HTMLInputElement).checked,
    ).toBe(false);
  });

  it('place les erreurs de la campagne sous leurs champs (VALIDATION_FAILED)', async () => {
    vi.mocked(api.updateCurrentCampaign).mockRejectedValue(
      validationError([
        { path: 'applicationsClosing', message: 'La clôture suit l’ouverture des candidatures.' },
        { path: 'maxStudentsPerSubject', message: 'Entre 1 et 4 étudiants.' },
      ]),
    );
    render(<CampaignSection />);
    await screen.findByText(/Campagne 2026-2027/);
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la campagne' }));
    await screen.findByText('La clôture suit l’ouverture des candidatures.');
    expect(screen.getByLabelText(/^Clôture des candidatures/).getAttribute('aria-invalid')).toBe(
      'true',
    );
    expect(
      screen.getByLabelText(/^Étudiants par sujet au maximum/).getAttribute('aria-invalid'),
    ).toBe('true');
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
    // Focus sur le premier champ invalide du formulaire (N-2).
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText(/^Clôture des candidatures/)),
    );
  });

  it('place sous la publication des sujets l’erreur d’ordre du calendrier', async () => {
    vi.mocked(api.updateCurrentCampaign).mockRejectedValue(
      validationError([
        {
          path: 'subjectsPublication',
          message:
            'La publication des sujets ne peut pas précéder la fin des propositions (16 février 2027).',
        },
      ]),
    );
    render(<CampaignSection />);
    await screen.findByText(/Campagne 2026-2027/);
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la campagne' }));
    await screen.findByText(
      'La publication des sujets ne peut pas précéder la fin des propositions (16 février 2027).',
    );
    expect(screen.getByLabelText(/^Publication des sujets/).getAttribute('aria-invalid')).toBe(
      'true',
    );
    // Sous le champ ; le récapitulatif n'apparaît pas dans une alerte.
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
  });

  it('affiche le refus de l’enregistrement, puis l’efface au succès suivant', async () => {
    vi.mocked(api.updateCurrentCampaign)
      .mockRejectedValueOnce(apiError(409, 'PFE_CAMPAIGN_CLOSED', 'La campagne est close.'))
      .mockResolvedValueOnce(campaign());
    render(<CampaignSection />);
    await screen.findByText(/Campagne 2026-2027/);
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la campagne' }));
    const refused = await findAlert('error', 'La campagne est close.');
    // Focus sur le message de l'API (N-2).
    await waitFor(() => expect(document.activeElement).toBe(refused));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la campagne' }));
    await findAlert('success', 'Les paramètres de la campagne sont enregistrés.');
    await waitFor(() => expect(document.querySelector('[data-tone="error"]')).toBeNull());
  });

  it('affiche l’erreur de l’API dans une alerte (aucune campagne en cours)', async () => {
    vi.mocked(api.getCurrentCampaign).mockRejectedValue(
      apiError(404, 'RESOURCE_NOT_FOUND', 'Aucune campagne en cours.'),
    );
    render(<CampaignSection />);
    await findAlert('error', 'Aucune campagne en cours.');
    expect(screen.queryByRole('button', { name: 'Enregistrer la campagne' })).toBeNull();
  });
});
