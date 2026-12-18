import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import {
  apiError,
  application,
  findAlert,
  subjectSummary,
  unnamedTeacher,
} from '../../testing/fixtures';
import { HomePage } from './home-page';

vi.mock('../../api');

const campaign = {
  id: 3,
  year: 2027,
  status: 'open' as const,
  currentPhase: 'applications' as const,
  proposalsDeadline: '2026-11-30',
  subjectsPublication: '2027-01-10',
  applicationsOpening: '2027-01-15',
  applicationsClosing: '2027-02-05',
  maxApplicationsPerStudent: 3,
  minSubjectsPerTeacher: 1,
  maxSubjectsPerTeacher: 4,
  maxStudentsPerSubject: 2,
  defenseDurationMinutes: 60,
  maxThesisSizeMb: 20,
  maxDocumentSizeMb: 10,
  documentReplacementAllowed: true,
};

beforeEach(() => {
  vi.mocked(api.getDashboardCounters).mockResolvedValue({ notifications: 0 });
});

describe('accueil du module PFE', () => {
  it('affiche le titre de la page', async () => {
    vi.mocked(api.getDashboard).mockResolvedValue({ kind: 'student', applications: [] });
    render(<HomePage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe("Projets de fin d'études");
    await screen.findByRole('navigation', { name: 'Accès rapides' });
  });

  it('montre à un étudiant ses liens, le calendrier et ses candidatures', async () => {
    vi.mocked(api.getDashboard).mockResolvedValue({
      kind: 'student',
      campaign,
      applications: [
        application(),
        application({
          id: 12,
          status: 'rejected',
          subject: subjectSummary({
            ref: 'PFE-2027-020',
            title: 'Jumeau numérique',
            supervisor: unnamedTeacher,
          }),
        }),
      ],
      assignment: null,
    });
    vi.mocked(api.getDashboardCounters).mockResolvedValue({
      notifications: 2,
      subjects: 12,
      applications: 1,
    });
    render(<HomePage />);

    const links = await screen.findByRole('navigation', { name: 'Accès rapides' });
    // Le nombre compte les sujets avec une place libre : le lien ouvre le catalogue ainsi filtré.
    const subjects = within(links).getByRole('link', { name: /Sujets de PFE/ });
    expect(subjects.textContent).toBe('Sujets de PFE (12 avec une place libre)');
    expect(subjects.getAttribute('href')).toBe('/pfe/etudiant/sujets?places=libres');
    expect(
      within(links)
        .getByRole('link', { name: /Mes candidatures/ })
        .getAttribute('href'),
    ).toBe('/pfe/etudiant/candidatures');
    expect(
      within(links)
        .getByRole('link', { name: /Mon PFE/ })
        .getAttribute('href'),
    ).toBe('/pfe/etudiant/pfe');
    expect(within(links).getByRole('link', { name: /Avis/ }).getAttribute('href')).toBe(
      '/pfe/avis',
    );
    await findAlert('info', '2 avis non lus');

    const calendar = screen.getByRole('table', { name: 'Calendrier de la campagne 2026-2027' });
    expect(within(calendar).getByText('05/02/2027')).toBeTruthy();

    const table = screen.getByRole('table', { name: 'Mes candidatures' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain('PFE-2027-014');
    expect(rows[0]?.textContent).toContain('Samia Belkacem');
    expect(rows[0]?.textContent).toContain('En attente');
    expect(rows[1]?.textContent).toContain('Refusée');
    expect(rows[1]?.textContent).toContain('—');
  });

  it('étudiant sans candidature ni affectation : un texte neutre, pas de tableau vide', async () => {
    vi.mocked(api.getDashboard).mockResolvedValue({
      kind: 'student',
      campaign,
      applications: [],
      assignment: null,
    });
    render(<HomePage />);
    const notice = await findAlert('info', 'Aucune candidature ni affectation');
    expect(notice.textContent).toContain('réservées aux étudiants de dernière année (3CS)');
    expect(
      within(notice).getByRole('link', { name: 'Parcourir les sujets' }).getAttribute('href'),
    ).toBe('/pfe/etudiant/sujets');
    expect(screen.queryByRole('table', { name: 'Mes candidatures' })).toBeNull();
    // Le calendrier de la campagne reste affiché.
    expect(screen.getByRole('table', { name: 'Calendrier de la campagne 2026-2027' })).toBeTruthy();
  });

  describe('maximum de candidatures : exactement quand l’API dit que l’étudiant peut candidater (N-4)', () => {
    const MAXIMUM = 'Vous pouvez avoir 3 candidatures en attente au maximum.';
    const student = (overrides: Partial<api.StudentDashboard>) =>
      vi.mocked(api.getDashboard).mockResolvedValue({
        kind: 'student',
        campaign,
        applications: [application()],
        assignment: null,
        canApply: true,
        ...overrides,
      });

    it('canApply, avec des candidatures', async () => {
      student({});
      render(<HomePage />);
      await screen.findByRole('table', { name: 'Mes candidatures' });
      expect(screen.getByText(MAXIMUM, { exact: false })).toBeTruthy();
      expect(screen.getByText(/Étape en cours : Candidatures\./)).toBeTruthy();
    });

    it('canApply, sans candidature : la phrase aussi (3CS qui n’a pas encore candidaté)', async () => {
      student({ applications: [] });
      render(<HomePage />);
      await findAlert('info', 'Aucune candidature ni affectation');
      expect(screen.getByText(MAXIMUM, { exact: false })).toBeTruthy();
    });

    it('pas canApply (hors de la dernière année, référentiel injoignable…) : rien, même avec des candidatures', async () => {
      student({ canApply: false });
      render(<HomePage />);
      await screen.findByRole('table', { name: 'Mes candidatures' });
      expect(screen.queryByText(/au maximum/)).toBeNull();
      // L'étape en cours reste dite.
      expect(screen.getByText(/Étape en cours : Candidatures\./)).toBeTruthy();
    });

    it('canApply absent (ancienne API) : rien', async () => {
      student({ canApply: undefined });
      render(<HomePage />);
      await screen.findByRole('table', { name: 'Mes candidatures' });
      expect(screen.queryByText(/au maximum/)).toBeNull();
    });

    it('rien pour un étudiant déjà affecté (canApply faux)', async () => {
      student({
        assignment: { id: 4, studentId: 'etu-0042', subjectRef: 'PFE-2027-014', projectId: 4 },
        canApply: false,
      });
      render(<HomePage />);
      await findAlert('success', 'Vous êtes affecté au sujet');
      expect(screen.queryByText(/au maximum/)).toBeNull();
    });
  });

  it('annonce l’affectation de l’étudiant', async () => {
    vi.mocked(api.getDashboard).mockResolvedValue({
      kind: 'student',
      campaign,
      applications: [],
      assignment: { id: 4, studentId: 'etu-0042', subjectRef: 'PFE-2027-014', projectId: 4 },
    });
    render(<HomePage />);
    const alert = await findAlert('success', 'Vous êtes affecté au sujet PFE-2027-014');
    expect(within(alert).getByRole('link', { name: 'Voir mon PFE' }).getAttribute('href')).toBe(
      '/pfe/etudiant/pfe',
    );
    // La cote du bandeau ne se coupe pas (UI-5, 360 px).
    expect(alert.querySelector('.banner-h .nobr')?.textContent).toBe('PFE-2027-014');
  });

  it('montre à un enseignant ses tâches', async () => {
    vi.mocked(api.getDashboard).mockResolvedValue({
      kind: 'teacher',
      toDo: {
        pendingApplications: 3,
        subjectsToRevise: 1,
        authorizationsToUpload: 0,
        reportsToFile: 2,
      },
      upcomingDefenses: [],
    });
    render(<HomePage />);
    const table = await screen.findByRole('table', { name: 'À faire' });
    const row = within(table).getByText('Candidatures en attente').closest('tr');
    expect(row?.textContent).toContain('3');
    // Chaque tâche mène à sa page ; les rapports passent par « Mes jurys » (toutes campagnes).
    expect(
      within(table).getByRole('link', { name: 'Candidatures en attente' }).getAttribute('href'),
    ).toBe('/pfe/enseignant/candidatures?statut=pending');
    expect(
      within(table)
        .getByRole('link', { name: 'Rapports de soutenance à déposer' })
        .getAttribute('href'),
    ).toBe('/pfe/enseignant/jurys');
  });

  it('donne à un enseignant les liens de ses pages, avec les nombres en attente', async () => {
    vi.mocked(api.getDashboard).mockResolvedValue({
      kind: 'teacher',
      toDo: {},
      upcomingDefenses: [],
    });
    vi.mocked(api.getDashboardCounters).mockResolvedValue({
      notifications: 0,
      subjects: 2,
      applications: 3,
      supervised: 1,
      juries: 0,
    });
    render(<HomePage />);
    const nav = await screen.findByRole('navigation', { name: 'Accès rapides' });
    const links = within(nav)
      .getAllByRole('link')
      .map((link) => [link.textContent, link.getAttribute('href')]);
    expect(links).toEqual([
      // Chaque nombre dit ce qu'il compte, ou ouvre la liste qu'il compte.
      ['Mes sujets (2 non refusés)', '/pfe/enseignant/sujets'],
      ['Candidatures reçues (3 en attente)', '/pfe/enseignant/candidatures?statut=pending'],
      ['Étudiants encadrés (1)', '/pfe/enseignant/encadres'],
      ['Mes jurys', '/pfe/enseignant/jurys'],
      ['Avis', '/pfe/avis'],
    ]);
  });

  it('montre à la scolarité les actions en attente', async () => {
    vi.mocked(api.getDashboard).mockResolvedValue({
      kind: 'administration',
      indicators: { subjectsProposed: 40 },
      pendingActions: [{ code: 'subjectsToReview', count: 5 }],
    });
    render(<HomePage />);
    const table = await screen.findByRole('table', { name: 'Actions en attente' });
    expect(within(table).getByText('Sujets à vérifier').closest('tr')?.textContent).toContain('5');
    const indicators = screen.getByRole('table', { name: 'Indicateurs de la campagne' });
    expect(within(indicators).getByText('Sujets proposés').closest('tr')?.textContent).toContain(
      '40',
    );
  });

  it('donne à la scolarité les liens de ses pages, avec les nombres en attente', async () => {
    vi.mocked(api.getDashboard).mockResolvedValue({
      kind: 'administration',
      indicators: {},
      pendingActions: [],
    });
    vi.mocked(api.getDashboardCounters).mockResolvedValue({
      notifications: 0,
      subjects: 5,
      assignments: 3,
      projects: 0,
      defenses: 2,
    });
    render(<HomePage />);
    const nav = await screen.findByRole('navigation', { name: 'Accès rapides' });
    const links = within(nav)
      .getAllByRole('link')
      .map((link) => [link.textContent, link.getAttribute('href')]);
    expect(links).toEqual([
      ['Sujets proposés (5 à vérifier)', '/pfe/administration/sujets'],
      ['État des affectations (3 sans affectation)', '/pfe/administration/affectations'],
      ['Suivi des dossiers', '/pfe/administration/dossiers?filtre=complete'],
      ['Soutenances par jour (2 programmées)', '/pfe/administration/soutenances'],
      ['Journal des opérations', '/pfe/administration/journal'],
      ['Paramètres de la campagne', '/pfe/administration/parametres'],
      ['Avis', '/pfe/avis'],
    ]);
  });

  it('accorde au singulier un nombre de 1 (N-7)', async () => {
    vi.mocked(api.getDashboard).mockResolvedValue({
      kind: 'administration',
      indicators: {},
      pendingActions: [],
    });
    vi.mocked(api.getDashboardCounters).mockResolvedValue({
      notifications: 1,
      subjects: 1,
      defenses: 1,
    });
    render(<HomePage />);
    const nav = await screen.findByRole('navigation', { name: 'Accès rapides' });
    const texts = within(nav)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(texts).toContain('Soutenances par jour (1 programmée)');
    expect(texts).toContain('Sujets proposés (1 à vérifier)');
  });

  it('mène chaque action en attente de la scolarité à sa page', async () => {
    vi.mocked(api.getDashboard).mockResolvedValue({
      kind: 'administration',
      indicators: { subjectsProposed: 40 },
      pendingActions: [
        { code: 'subjectsToReview', count: 5 },
        { code: 'studentsWithoutSubject', count: 4 },
        { code: 'inconsistencies', count: 1 },
        { code: 'projectsToSchedule', count: 2 },
        { code: 'reportsExpected', count: 3 },
      ],
    });
    render(<HomePage />);
    const table = await screen.findByRole('table', { name: 'Actions en attente' });
    const links = within(table)
      .getAllByRole('link')
      .map((link) => [link.textContent, link.getAttribute('href')]);
    expect(links).toEqual([
      ['Sujets à vérifier', '/pfe/administration/sujets'],
      ['Étudiants sans sujet', '/pfe/administration/affectations?etat=unassigned'],
      ["Incohérences d'affectation", '/pfe/administration/affectations'],
      ['Dossiers à programmer', '/pfe/administration/dossiers?filtre=complete'],
      ['Rapports de soutenance attendus', '/pfe/administration/soutenances'],
    ]);
  });

  it('exporte les indicateurs de la campagne', async () => {
    vi.mocked(api.exportDashboard)
      .mockRejectedValueOnce(
        apiError(404, 'RESOURCE_NOT_FOUND', 'Aucune campagne en cours : aucun indicateur.'),
      )
      .mockResolvedValueOnce(undefined);
    vi.mocked(api.getDashboard).mockResolvedValue({
      kind: 'administration',
      indicators: { subjectsProposed: 40 },
      pendingActions: [],
    });
    render(<HomePage />);
    const button = await screen.findByRole('button', { name: 'Exporter les indicateurs' });
    fireEvent.click(button);
    const refused = await findAlert('error', 'Aucune campagne en cours : aucun indicateur.');
    // Export refusé : focus sur le message (N-2).
    await waitFor(() => expect(document.activeElement).toBe(refused));
    fireEvent.click(button);
    await waitFor(() => expect(api.exportDashboard).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(document.querySelector('[data-tone="error"]')).toBeNull());
  });

  it('affiche l’erreur de l’API dans une alerte', async () => {
    vi.mocked(api.getDashboard).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Le service PFE est momentanément indisponible.'),
    );
    render(<HomePage />);
    await findAlert('error', 'Le service PFE est momentanément indisponible.');
  });

  it('affiche le tableau de bord même si les compteurs sont indisponibles', async () => {
    vi.mocked(api.getDashboard).mockResolvedValue({
      kind: 'student',
      applications: [application()],
      assignment: null,
    });
    vi.mocked(api.getDashboardCounters).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Compteurs indisponibles.'),
    );
    render(<HomePage />);
    const table = await screen.findByRole('table', { name: 'Mes candidatures' });
    expect(within(table).getAllByRole('row')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Sujets de PFE' })).toBeTruthy();
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
  });
});
