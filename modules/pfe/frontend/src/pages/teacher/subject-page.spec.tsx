import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import { navigateTo } from '../../navigation';
import {
  activityEntry,
  apiError,
  campaign,
  findAlert,
  staff,
  subject,
  validationError,
} from '../../testing/fixtures';
import { TeacherSubjectPage } from './subject-page';

vi.mock('../../api');
vi.mock('../../navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../navigation')>()),
  navigateTo: vi.fn(),
}));

const draft = subject({ ref: 'PFE-2027-015', status: 'draft', title: 'Vision industrielle' });

const history = [
  activityEntry({ id: 3, action: 'Rappel envoyé', person: null }),
  activityEntry({ id: 2, action: 'Sujet validé', person: staff, detail: 'Publié aux étudiants' }),
  activityEntry({ id: 1, action: 'Sujet soumis' }),
];

beforeEach(() => {
  vi.mocked(navigateTo).mockReset();
  vi.mocked(api.getSubject).mockResolvedValue(subject());
  vi.mocked(api.listSubjectHistory).mockResolvedValue({ data: history });
  vi.mocked(api.getCurrentCampaign).mockResolvedValue(campaign());
  vi.mocked(api.listCatalogDomains).mockResolvedValue({ data: ['Sécurité'] });
  vi.mocked(api.updateSubject).mockResolvedValue(draft);
  vi.mocked(api.deleteSubject).mockResolvedValue(undefined);
  vi.mocked(api.closeSubject).mockResolvedValue(undefined);
});

const renderPage = (ref = 'PFE-2027-014') => render(<TeacherSubjectPage params={{ ref }} />);

describe('sujet de l’enseignant', () => {
  it('affiche le titre, la fiche et l’historique du sujet', async () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sujet PFE-2027-014');

    const sheet = await screen.findByRole('table', { name: 'Fiche du sujet' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Détection d’anomalies dans les réseaux industriels',
    );
    expect(within(sheet).getByText('Technologies').closest('tr')?.textContent).toContain(
      'Python, Kafka',
    );
    expect(within(sheet).getByText('Statut').closest('tr')?.textContent).toContain('Validé');

    const table = screen.getByRole('table', { name: 'Historique du sujet' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(3);
    expect(rows[1]?.textContent).toContain('Sujet validé');
    expect(rows[1]?.textContent).toContain('Publié aux étudiants');
    // Colonne « Par » : opération automatique, « — » ; personnel administratif, « Scolarité (…) ».
    expect(rows.map((row) => within(row).getAllByRole('cell')[2]?.textContent)).toEqual([
      '—',
      'Scolarité (adm-0001)',
      'Samia Belkacem',
    ]);
    expect(api.getSubject).toHaveBeenCalledWith('PFE-2027-014');
  });

  describe('brouillon', () => {
    beforeEach(() => {
      vi.mocked(api.getSubject).mockResolvedValue(draft);
    });

    it('propose de le compléter, de le soumettre ou de le supprimer', async () => {
      renderPage('PFE-2027-015');
      await screen.findByRole('heading', { name: 'Compléter le brouillon' });
      expect((screen.getByLabelText(/^Titre/) as HTMLInputElement).value).toBe(
        'Vision industrielle',
      );
      expect((screen.getByLabelText('Résultat attendu 1') as HTMLInputElement).value).toBe(
        'Prototype de détection',
      );
      expect((screen.getByLabelText('Résultat attendu 2') as HTMLInputElement).value).toBe(
        'Rapport d’évaluation',
      );
      expect(screen.getByRole('button', { name: 'Soumettre à la scolarité' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Enregistrer le brouillon' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Supprimer le brouillon' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Clôturer le sujet' })).toBeNull();
    });

    it('enregistre les modifications du brouillon', async () => {
      renderPage('PFE-2027-015');
      fireEvent.change(await screen.findByLabelText(/^Description/), { target: { value: '' } });
      fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' }));

      await waitFor(() =>
        expect(navigateTo).toHaveBeenCalledWith('/pfe/enseignant/sujets?brouillon=PFE-2027-015'),
      );
      expect(api.updateSubject).toHaveBeenCalledWith('PFE-2027-015', {
        title: 'Vision industrielle',
        domain: 'Sécurité',
        description: null,
        problemStatement: 'Comment détecter tôt une intrusion sans gêner la production ?',
        expectedResults: ['Prototype de détection', 'Rapport d’évaluation'],
        technologies: ['Python', 'Kafka'],
        skills: 'Réseaux, apprentissage automatique',
        conditions: null,
        capacity: 2,
        submit: false,
      });
    });

    it('garde intact un résultat attendu qui contient « ; »', async () => {
      const results = ['Mesurer la latence ; puis le débit', 'Rapport d’évaluation'];
      vi.mocked(api.getSubject).mockResolvedValue({ ...draft, expectedResults: results });
      renderPage('PFE-2027-015');
      fireEvent.click(await screen.findByRole('button', { name: 'Enregistrer le brouillon' }));

      await waitFor(() => expect(navigateTo).toHaveBeenCalled());
      expect(vi.mocked(api.updateSubject).mock.calls[0]?.[1].expectedResults).toEqual(results);
    });

    it('affiche sous le champ l’erreur VALIDATION_FAILED', async () => {
      vi.mocked(api.updateSubject).mockRejectedValue(
        validationError([{ path: 'title', message: 'Saisissez le titre du sujet.' }]),
      );
      renderPage('PFE-2027-015');
      fireEvent.click(await screen.findByRole('button', { name: 'Soumettre à la scolarité' }));
      await screen.findByText('Saisissez le titre du sujet.');
      expect(screen.getByLabelText(/^Titre/).getAttribute('aria-invalid')).toBe('true');
      const summary = await findAlert('error', 'Corrigez les champs signalés');
      expect(summary.querySelector('li')?.textContent).toBe(
        'Titre\u00a0: Saisissez le titre du sujet.',
      );
    });

    it('supprime le brouillon après confirmation', async () => {
      renderPage('PFE-2027-015');
      fireEvent.click(await screen.findByRole('button', { name: 'Supprimer le brouillon' }));
      await findAlert('warning', 'Supprimer le brouillon PFE-2027-015\u202f?');
      fireEvent.click(screen.getByRole('button', { name: 'Confirmer la suppression' }));

      await waitFor(() =>
        expect(navigateTo).toHaveBeenCalledWith('/pfe/enseignant/sujets?supprime=PFE-2027-015'),
      );
      expect(api.deleteSubject).toHaveBeenCalledWith('PFE-2027-015');
    });

    it('suppression refusée : focus sur le message de l’API (N-2)', async () => {
      vi.mocked(api.deleteSubject).mockRejectedValue(
        apiError(409, 'RESOURCE_CONFLICT', 'Le sujet est déjà soumis.'),
      );
      renderPage('PFE-2027-015');
      fireEvent.click(await screen.findByRole('button', { name: 'Supprimer le brouillon' }));
      fireEvent.click(screen.getByRole('button', { name: 'Confirmer la suppression' }));
      const refused = await findAlert('error', 'Le sujet est déjà soumis.');
      await waitFor(() => expect(document.activeElement).toBe(refused));
      expect(navigateTo).not.toHaveBeenCalled();
    });

    it('ne supprime rien si l’enseignant annule', async () => {
      renderPage('PFE-2027-015');
      fireEvent.click(await screen.findByRole('button', { name: 'Supprimer le brouillon' }));
      fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
      expect(screen.queryByRole('button', { name: 'Confirmer la suppression' })).toBeNull();
      expect(api.deleteSubject).not.toHaveBeenCalled();
    });
  });

  it('montre la remarque de la scolarité et resoumet un sujet à modifier', async () => {
    vi.mocked(api.getSubject).mockResolvedValue(
      subject({
        status: 'changes-requested',
        changeRequest: {
          remark: 'Précisez le jeu de données, comme pour PFE-2026-004.',
          dueDate: '2026-12-20',
        },
      }),
    );
    renderPage();
    const alert = await findAlert('warning', 'Modifications demandées par la scolarité');
    expect(alert.textContent).toContain('Précisez le jeu de données, comme pour PFE-2026-004.');
    // La cote de la remarque ne se coupe pas (M-1).
    expect([...alert.querySelectorAll('.nobr')].map((element) => element.textContent)).toEqual([
      'PFE-2026-004',
    ]);
    expect(alert.textContent).toContain('Resoumettez avant le 20/12/2026.');
    expect(screen.getByRole('button', { name: 'Enregistrer les modifications' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Supprimer le brouillon' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Soumettre de nouveau' }));
    await waitFor(() =>
      expect(navigateTo).toHaveBeenCalledWith('/pfe/enseignant/sujets?soumis=PFE-2027-014'),
    );
    expect(vi.mocked(api.updateSubject).mock.calls[0]?.[1]).toMatchObject({ submit: true });
  });

  it('affiche deux résultats attendus identiques sans conflit de clé', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(api.getSubject).mockResolvedValue(
      subject({ expectedResults: ['Rapport', 'Rapport'] }),
    );
    renderPage();
    const sheet = await screen.findByRole('table', { name: 'Fiche du sujet' });
    const row = within(sheet).getByText('Résultats attendus').closest('tr') as HTMLElement;
    expect(within(row).getAllByRole('listitem')).toHaveLength(2);
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('indique qu’un sujet soumis attend la décision de la scolarité', async () => {
    vi.mocked(api.getSubject).mockResolvedValue(subject({ status: 'submitted' }));
    renderPage();
    await findAlert('info', 'Le sujet attend la décision de la scolarité');
    expect(screen.queryByRole('button', { name: /Soumettre/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clôturer le sujet' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Voir les candidatures' })).toBeNull();
  });

  it('montre le motif d’un sujet refusé', async () => {
    vi.mocked(api.getSubject).mockResolvedValue(
      subject({ status: 'rejected', rejectionReason: 'Sujet trop proche du PFE-2026-031.' }),
    );
    renderPage();
    const alert = await findAlert('warning', 'Sujet refusé par la scolarité');
    expect(alert.textContent).toContain('Sujet trop proche du PFE-2026-031.');
    expect(screen.queryByRole('button', { name: 'Clôturer le sujet' })).toBeNull();
  });

  describe('sujet validé', () => {
    it('donne les candidatures et clôture le sujet après confirmation', async () => {
      renderPage();
      const link = await screen.findByRole('link', { name: 'Voir les candidatures' });
      expect(link.getAttribute('href')).toBe('/pfe/enseignant/candidatures?sujet=PFE-2027-014');
      expect(screen.getByText(/1 affecté sur 2 · 3 candidatures/)).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'Clôturer le sujet' }));
      await findAlert('warning', 'Clôturer le sujet PFE-2027-014\u202f?');
      fireEvent.click(screen.getByRole('button', { name: 'Confirmer la clôture' }));

      const closed = await findAlert('success', 'Le sujet PFE-2027-014 est clôturé.');
      expect(api.closeSubject).toHaveBeenCalledWith('PFE-2027-014');
      await waitFor(() => expect(api.getSubject).toHaveBeenCalledTimes(2));
      // Focus sur la confirmation (N-2).
      await waitFor(() => expect(document.activeElement).toBe(closed));
    });

    it('affiche l’erreur de clôture puis l’efface quand une nouvelle tentative réussit', async () => {
      vi.mocked(api.closeSubject)
        .mockRejectedValueOnce(
          apiError(503, 'SERVICE_UNAVAILABLE', 'Le service PFE est momentanément indisponible.'),
        )
        .mockResolvedValueOnce(undefined);
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Clôturer le sujet' }));
      fireEvent.click(screen.getByRole('button', { name: 'Confirmer la clôture' }));
      const refused = await findAlert('error', 'Le service PFE est momentanément indisponible.');
      // Focus sur le message de l'API (N-2).
      await waitFor(() => expect(document.activeElement).toBe(refused));

      fireEvent.click(screen.getByRole('button', { name: 'Confirmer la clôture' }));
      await findAlert('success', 'Le sujet PFE-2027-014 est clôturé.');
      expect(document.querySelector('[data-tone="error"]')).toBeNull();
    });
  });

  it('ne propose plus la clôture d’un sujet clôturé', async () => {
    vi.mocked(api.getSubject).mockResolvedValue(subject({ status: 'closed', placesLeft: 0 }));
    renderPage();
    await findAlert('info', "Le sujet est clôturé\u00a0: il n'accepte plus de candidature.");
    expect(screen.getByRole('link', { name: 'Voir les candidatures' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Clôturer le sujet' })).toBeNull();
  });

  it('affiche la fiche même si l’historique est indisponible', async () => {
    vi.mocked(api.listSubjectHistory).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Historique momentanément indisponible.'),
    );
    renderPage();
    await screen.findByRole('table', { name: 'Fiche du sujet' });
    const alert = await findAlert('error', 'Historique momentanément indisponible.');
    expect(alert.textContent).toContain('Historique indisponible');
  });

  it('affiche l’erreur de l’API dans une alerte', async () => {
    vi.mocked(api.getSubject).mockRejectedValue(
      apiError(404, 'RESOURCE_NOT_FOUND', 'Ce sujet est introuvable.'),
    );
    renderPage();
    await findAlert('error', 'Ce sujet est introuvable.');
  });
});
