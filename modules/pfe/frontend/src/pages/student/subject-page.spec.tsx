import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import {
  apiError,
  application,
  campaign,
  findAlert,
  subject,
  subjectSummary,
  validationError,
} from '../../testing/fixtures';
import { StudentSubjectPage } from './subject-page';

vi.mock('../../api');

const params = { ref: 'PFE-2027-014' };

beforeEach(() => {
  vi.mocked(api.getSubject).mockResolvedValue(subject());
  vi.mocked(api.getSubjectEligibility).mockResolvedValue({ eligible: true, reasons: [] });
  vi.mocked(api.listMyApplications).mockResolvedValue({ data: [] });
  vi.mocked(api.createApplication).mockResolvedValue(application());
  vi.mocked(api.getCurrentCampaign).mockResolvedValue(campaign({ currentPhase: 'applications' }));
});

describe('fiche d’un sujet (étudiant)', () => {
  it('affiche le titre du sujet et sa fiche', async () => {
    render(<StudentSubjectPage params={params} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sujet PFE-2027-014');

    const table = await screen.findByRole('table', { name: 'Fiche du sujet' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Détection d’anomalies dans les réseaux industriels',
    );
    expect(within(table).getByText('Encadrant').closest('tr')?.textContent).toContain(
      'Samia Belkacem',
    );
    expect(within(table).getByText('Technologies').closest('tr')?.textContent).toContain(
      'Python, Kafka',
    );
    expect(within(table).getByText('Places').closest('tr')?.textContent).toContain('1 sur 2');
    expect(api.getSubject).toHaveBeenCalledWith('PFE-2027-014');
  });

  it('envoie la candidature avec le message', async () => {
    render(<StudentSubjectPage params={params} />);
    fireEvent.change(await screen.findByLabelText("Message à l'encadrant"), {
      target: { value: 'J’ai suivi le module de sécurité des réseaux.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer ma candidature' }));

    const done = await findAlert(
      'success',
      'Votre candidature au sujet PFE-2027-014 est enregistrée.',
    );
    // Focus sur la confirmation, pas sur la page (N-2).
    await waitFor(() => expect(document.activeElement).toBe(done));
    expect(api.createApplication).toHaveBeenCalledWith({
      subjectRef: 'PFE-2027-014',
      message: 'J’ai suivi le module de sécurité des réseaux.',
    });
  });

  it('affiche sous le champ l’erreur VALIDATION_FAILED des conditions', async () => {
    vi.mocked(api.getSubject).mockResolvedValue(
      subject({ conditions: 'Stage en entreprise à Alger.' }),
    );
    vi.mocked(api.createApplication).mockRejectedValue(
      validationError([
        { path: 'conditionsAccepted', message: 'Acceptez les conditions particulières du sujet.' },
      ]),
    );
    render(<StudentSubjectPage params={params} />);
    const checkbox = await screen.findByLabelText(/J'accepte les conditions particulières/);
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer ma candidature' }));

    await screen.findByText('Acceptez les conditions particulières du sujet.');
    expect(checkbox.getAttribute('aria-invalid')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(checkbox));
    expect(api.createApplication).toHaveBeenCalledWith({
      subjectRef: 'PFE-2027-014',
      conditionsAccepted: false,
    });
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
  });

  it('affiche dans une alerte une erreur de l’API à l’envoi', async () => {
    vi.mocked(api.createApplication).mockRejectedValue(
      apiError(
        422,
        'PFE_APPLICATION_LIMIT_REACHED',
        'Vous avez déjà 3 candidatures en attente, le maximum.',
      ),
    );
    render(<StudentSubjectPage params={params} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Envoyer ma candidature' }));
    const error = await findAlert('error', 'Vous avez déjà 3 candidatures en attente, le maximum.');
    await waitFor(() => expect(document.activeElement).toBe(error));
  });

  it('candidature refusée par l’API (R46, 403) : son message', async () => {
    vi.mocked(api.createApplication).mockRejectedValue(
      apiError(
        403,
        'PFE_NOT_IN_SCOPE',
        'Réservé aux étudiants de dernière année (3CS) inscrits cette année universitaire.',
      ),
    );
    render(<StudentSubjectPage params={params} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Envoyer ma candidature' }));
    const alert = await findAlert(
      'error',
      'Réservé aux étudiants de dernière année (3CS) inscrits cette année universitaire.',
    );
    expect(alert.textContent).toContain("La candidature n'a pas été envoyée");
  });

  it('référentiel injoignable à l’envoi (503) : son message', async () => {
    vi.mocked(api.createApplication).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Le référentiel ne répond pas. Réessayez plus tard.'),
    );
    render(<StudentSubjectPage params={params} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Envoyer ma candidature' }));
    await findAlert('error', 'Le référentiel ne répond pas. Réessayez plus tard.');
  });

  it('étudiant hors de la dernière année : pas de formulaire, la raison', async () => {
    vi.mocked(api.getSubjectEligibility).mockResolvedValue({
      eligible: false,
      reasons: [
        'Réservé aux étudiants de dernière année (3CS) inscrits cette année universitaire.',
      ],
    });
    render(<StudentSubjectPage params={params} />);
    await findAlert(
      'warning',
      'Réservé aux étudiants de dernière année (3CS) inscrits cette année universitaire.',
    );
    expect(screen.queryByRole('form', { name: 'Candidater au sujet PFE-2027-014' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Envoyer ma candidature' })).toBeNull();
  });

  it('éligibilité introuvable (404, sujets pas encore publiés) : avis neutre, pas de formulaire', async () => {
    vi.mocked(api.getSubjectEligibility).mockRejectedValue(
      apiError(404, 'RESOURCE_NOT_FOUND', "Ce sujet n'existe pas."),
    );
    render(<StudentSubjectPage params={params} />);
    await screen.findByRole('table', { name: 'Fiche du sujet' });
    const notice = await findAlert('info', 'Candidature impossible pour l’instant');
    expect(notice.textContent).toContain("Ce sujet n'existe pas.");
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Envoyer ma candidature' })).toBeNull();
  });

  it('le formulaire rappelle le maximum de candidatures en attente (N-4)', async () => {
    render(<StudentSubjectPage params={params} />);
    const form = await screen.findByRole('form', { name: 'Candidater au sujet PFE-2027-014' });
    expect(form.textContent).toContain('Vous pouvez avoir 3 candidatures en attente au maximum.');
    expect(api.getCurrentCampaign).toHaveBeenCalled();
  });

  it('sans la campagne, le formulaire reste, sans le rappel du maximum', async () => {
    vi.mocked(api.getCurrentCampaign).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Indisponible.'),
    );
    render(<StudentSubjectPage params={params} />);
    const form = await screen.findByRole('form', { name: 'Candidater au sujet PFE-2027-014' });
    expect(form.textContent).not.toContain('candidatures en attente');
  });

  it('pas de rappel du maximum pour un étudiant qui ne peut pas candidater (N-4)', async () => {
    vi.mocked(api.getSubjectEligibility).mockResolvedValue({
      eligible: false,
      reasons: [
        'Réservé aux étudiants de dernière année (3CS) inscrits cette année universitaire.',
      ],
    });
    render(<StudentSubjectPage params={params} />);
    await findAlert('warning', 'Vous ne pouvez pas candidater à ce sujet');
    expect(screen.queryByText(/candidatures en attente au maximum/)).toBeNull();
  });

  it('le message à l’encadrant tient sur plusieurs lignes', async () => {
    render(<StudentSubjectPage params={params} />);
    expect((await screen.findByLabelText(/^Message à l'encadrant/)).tagName).toBe('TEXTAREA');
  });

  it('explique pourquoi l’étudiant ne peut pas candidater', async () => {
    vi.mocked(api.getSubjectEligibility).mockResolvedValue({
      eligible: false,
      reasons: ['Les candidatures sont closes.'],
    });
    render(<StudentSubjectPage params={params} />);
    await findAlert('warning', 'Les candidatures sont closes.');
    expect(screen.queryByRole('button', { name: 'Envoyer ma candidature' })).toBeNull();
  });

  it('montre la candidature déjà envoyée à ce sujet', async () => {
    vi.mocked(api.getSubjectEligibility).mockResolvedValue({
      eligible: false,
      reasons: ['Vous avez déjà candidaté à ce sujet.'],
    });
    vi.mocked(api.listMyApplications).mockResolvedValue({
      data: [
        application({
          id: 9,
          status: 'withdrawn',
          subject: subjectSummary({ ref: 'PFE-2027-001' }),
        }),
        application(),
      ],
    });
    render(<StudentSubjectPage params={params} />);
    await findAlert('info', 'Votre candidature\u00a0: en attente');
  });

  it('la cote du motif de la candidature ne se coupe pas (M-1)', async () => {
    vi.mocked(api.getSubjectEligibility).mockResolvedValue({
      eligible: false,
      reasons: ['Vous avez déjà candidaté à ce sujet.'],
    });
    vi.mocked(api.listMyApplications).mockResolvedValue({
      data: [
        application({
          status: 'rejected',
          rejectionReason: 'Sujet proche de PFE-2027-002, déjà attribué.',
        }),
      ],
    });
    render(<StudentSubjectPage params={params} />);
    const notice = await findAlert('info', 'Votre candidature : refusée');
    expect([...notice.querySelectorAll('.nobr')].map((element) => element.textContent)).toEqual([
      'PFE-2027-002',
    ]);
    expect(notice.textContent).toContain('Motif : Sujet proche de PFE-2027-002, déjà attribué.');
  });

  it('la cote du message de l’avis « candidature impossible » ne se coupe pas (M-1)', async () => {
    vi.mocked(api.getSubjectEligibility).mockRejectedValue(
      apiError(404, 'RESOURCE_NOT_FOUND', "Le sujet PFE-2027-014 n'est pas encore publié."),
    );
    render(<StudentSubjectPage params={params} />);
    const notice = await findAlert('info', 'Candidature impossible pour l’instant');
    expect([...notice.querySelectorAll('.nobr')].map((element) => element.textContent)).toEqual([
      'PFE-2027-014',
    ]);
  });

  it('affiche l’erreur de chargement dans une alerte', async () => {
    vi.mocked(api.getSubject).mockRejectedValue(
      apiError(404, 'RESOURCE_NOT_FOUND', 'Sujet introuvable.'),
    );
    render(<StudentSubjectPage params={params} />);
    await findAlert('error', 'Sujet introuvable.');
  });

  it('affiche la fiche même si l’éligibilité est indisponible', async () => {
    vi.mocked(api.getSubjectEligibility).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Éligibilité momentanément indisponible.'),
    );
    render(<StudentSubjectPage params={params} />);
    await screen.findByRole('table', { name: 'Fiche du sujet' });
    await findAlert('error', 'Éligibilité momentanément indisponible.');
    expect(screen.queryByRole('button', { name: 'Envoyer ma candidature' })).toBeNull();
  });

  it('affiche la fiche et le formulaire même si les candidatures sont indisponibles', async () => {
    vi.mocked(api.listMyApplications).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Le serveur est injoignable.'),
    );
    render(<StudentSubjectPage params={params} />);
    await screen.findByRole('table', { name: 'Fiche du sujet' });
    expect(await screen.findByRole('button', { name: 'Envoyer ma candidature' })).toBeTruthy();
  });
});
