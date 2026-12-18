import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import {
  apiError,
  assignmentRow,
  findAlert,
  pageOf,
  teacher,
  validationError,
} from '../../testing/fixtures';
import { AdminAssignmentsPage } from './assignments-page';

vi.mock('../../api');

const assigned = assignmentRow();
const pending = assignmentRow({
  student: { id: 'etu-0043', firstName: 'Lina', lastName: 'Mansouri' },
  state: 'pending',
  assignment: null,
  supervisor: null,
  pendingApplications: 2,
});
const unnamed = assignmentRow({
  student: { id: 'etu-0044', firstName: null, lastName: null },
  promotionId: null,
  state: 'unassigned',
  assignment: null,
  supervisor: null,
  pendingApplications: 0,
});

const okChecks: api.Check[] = [
  {
    code: 'CAPACITY',
    ok: true,
    message: "Aucun sujet ne compte plus d'étudiants affectés que de places.",
  },
  {
    code: 'SUBJECTS_WITHOUT_APPLICATION',
    ok: false,
    message: '1 sujet ouvert sans candidature : PFE-2027-020.',
    detail: {
      subjects: [{ ref: 'PFE-2027-020', title: 'Jumeau numérique', supervisor: teacher }],
    },
  },
];

beforeEach(() => {
  vi.mocked(api.listAssignments).mockResolvedValue(pageOf([assigned, pending, unnamed]));
  vi.mocked(api.listAssignmentChecks).mockResolvedValue({ data: okChecks });
  vi.mocked(api.cancelAssignment).mockResolvedValue(undefined);
  vi.mocked(api.exportAssignments).mockResolvedValue(undefined);
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

async function rows() {
  const table = await screen.findByRole('table', { name: 'Affectations des étudiants' });
  return within(table).getAllByRole('row').slice(1);
}

describe('état des affectations (scolarité)', () => {
  it('affiche le titre et l’état de chaque étudiant', async () => {
    render(<AdminAssignmentsPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('État des affectations');

    const [first, second, third] = await rows();
    expect(first?.textContent).toContain('Yacine Haddad');
    expect(first?.textContent).toContain('etu-0042');
    expect(first?.textContent).toContain('pro-2026-3cs-ia');
    expect(first?.textContent).toContain('PFE-2027-014');
    expect(first?.textContent).toContain('Samia Belkacem');
    expect(first?.textContent).toContain('10/02/2027');
    expect(first?.textContent).toContain('Affecté');
    // Cote du sujet d'un seul tenant (UI-5).
    expect(first?.querySelector('[data-label="Sujet"] .nobr')?.textContent).toBe('PFE-2027-014');
    expect(second?.textContent).toContain('2 candidatures en attente');
    expect(second?.textContent).toContain('En attente');
    expect(within(second as HTMLElement).queryByRole('button')).toBeNull();
    // Étudiant sans nom : « — », et son identifiant dans sa colonne.
    expect(third?.textContent).toContain('—');
    expect(third?.textContent).toContain('etu-0044');
    expect(third?.textContent).toContain('Aucun sujet');
    expect(third?.textContent).toContain('Sans sujet');
    expect(api.listAssignments).toHaveBeenCalledWith({ page: 1, pageSize: 25 });
  });

  it('affiche les contrôles de la campagne', async () => {
    render(<AdminAssignmentsPage />);
    const table = await screen.findByRole('table', { name: 'Contrôles des affectations' });
    // Un seul libellé : le titre de la section, le tableau ne le répète pas à l'écran.
    expect(
      screen.getByRole('heading', { level: 2, name: 'Contrôles des affectations' }),
    ).toBeTruthy();
    expect(table.querySelector('caption')?.className).toBe('vh');
    const [capacity, withoutApplication] = within(table).getAllByRole('row').slice(1);
    expect(capacity?.textContent).toContain('Places des sujets');
    expect(capacity?.textContent).toContain('Conforme');
    expect(withoutApplication?.textContent).toContain('À régler');
    expect(withoutApplication?.textContent).toContain(
      'PFE-2027-020 · Jumeau numérique (Samia Belkacem)',
    );
  });

  it('garde l’état si les contrôles sont indisponibles', async () => {
    vi.mocked(api.listAssignmentChecks).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Contrôles momentanément indisponibles.'),
    );
    render(<AdminAssignmentsPage />);
    await findAlert('error', 'Contrôles momentanément indisponibles.');
    expect(await rows()).toHaveLength(3);
  });

  it('filtre sur l’état donné par l’adresse (lien de l’accueil)', async () => {
    window.history.replaceState(null, '', '/pfe/administration/affectations?etat=unassigned');
    render(<AdminAssignmentsPage />);
    await rows();
    expect(api.listAssignments).toHaveBeenCalledWith({
      state: 'unassigned',
      page: 1,
      pageSize: 25,
    });
    expect(api.listAssignments).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Sans sujet' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('écrit l’état choisi dans l’adresse', async () => {
    window.history.replaceState(null, '', '/pfe/administration/affectations');
    render(<AdminAssignmentsPage />);
    await screen.findByRole('table', { name: 'Affectations des étudiants' });
    fireEvent.click(screen.getByRole('button', { name: 'En attente' }));
    expect(window.location.search).toBe('?etat=pending');
    fireEvent.click(screen.getByRole('button', { name: 'Tous' }));
    expect(window.location.search).toBe('');
  });

  it('filtre par étudiant, promotion, encadrant et état', async () => {
    render(<AdminAssignmentsPage />);
    await rows();
    fireEvent.change(screen.getByLabelText(/^Étudiant/), { target: { value: ' haddad ' } });
    fireEvent.change(screen.getByLabelText(/^Promotion/), { target: { value: 'pro-2026-3cs-ia' } });
    fireEvent.change(screen.getByLabelText(/^Encadrant/), { target: { value: 'ens-0007' } });
    fireEvent.click(screen.getByRole('button', { name: 'Filtrer' }));
    await waitFor(() =>
      expect(api.listAssignments).toHaveBeenLastCalledWith({
        q: 'haddad',
        promotionId: 'pro-2026-3cs-ia',
        teacherId: 'ens-0007',
        page: 1,
        pageSize: 25,
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Affectés' }));
    await waitFor(() =>
      expect(api.listAssignments).toHaveBeenLastCalledWith({
        q: 'haddad',
        promotionId: 'pro-2026-3cs-ia',
        teacherId: 'ens-0007',
        state: 'assigned',
        page: 1,
        pageSize: 25,
      }),
    );
  });

  it('place les erreurs des filtres sous leurs champs (VALIDATION_FAILED)', async () => {
    vi.mocked(api.listAssignments).mockRejectedValue(
      validationError([
        { path: 'query.q', message: 'Recherche trop longue.' },
        { path: 'query.promotionId', message: 'Promotion trop longue.' },
        { path: 'query.teacherId', message: 'Identifiant attendu : ens-NNNN.' },
        { path: 'query.page', message: 'Page invalide.' },
      ]),
    );
    render(<AdminAssignmentsPage />);
    await screen.findByText('Identifiant attendu : ens-NNNN.');
    expect(screen.getByLabelText(/^Étudiant/).getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText(/^Promotion/).getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText(/^Encadrant/).getAttribute('aria-invalid')).toBe('true');
    const alert = await findAlert('error', 'Page invalide.');
    expect(alert.textContent).not.toContain('Recherche trop longue.');
  });

  it('affiche l’erreur de l’API dans une alerte', async () => {
    vi.mocked(api.listAssignments).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Le service PFE est momentanément indisponible.'),
    );
    render(<AdminAssignmentsPage />);
    await findAlert('error', 'Le service PFE est momentanément indisponible.');
  });

  it('exporte l’état filtré en PDF et en Excel', async () => {
    render(<AdminAssignmentsPage />);
    await rows();
    fireEvent.change(screen.getByLabelText(/^Étudiant/), { target: { value: 'haddad' } });
    fireEvent.click(screen.getByRole('button', { name: 'Filtrer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sans sujet' }));
    fireEvent.click(screen.getByRole('button', { name: 'Exporter en PDF' }));
    await waitFor(() =>
      expect(api.exportAssignments).toHaveBeenCalledWith({
        format: 'pdf',
        q: 'haddad',
        state: 'unassigned',
      }),
    );
    const excel = screen.getByRole('button', { name: 'Exporter en Excel' });
    excel.focus();
    fireEvent.click(excel);
    await waitFor(() =>
      expect(api.exportAssignments).toHaveBeenLastCalledWith({
        format: 'xlsx',
        q: 'haddad',
        state: 'unassigned',
      }),
    );
    // Export réussi : le bouton, resté sur la page, garde le focus (N-2).
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Exporter en Excel' }).getAttribute('aria-busy'),
      ).toBeNull(),
    );
    expect(document.activeElement).toBe(excel);
  });

  it('signale un export refusé', async () => {
    vi.mocked(api.exportAssignments).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Export momentanément indisponible.'),
    );
    render(<AdminAssignmentsPage />);
    await rows();
    fireEvent.click(screen.getByRole('button', { name: 'Exporter en Excel' }));
    const alert = await findAlert('error', 'Export momentanément indisponible.');
    expect(alert.textContent).toContain("L'export n'a pas abouti");
    // Export refusé : focus sur le message (N-2).
    await waitFor(() => expect(document.activeElement).toBe(alert));
  });

  describe('annulation d’une affectation', () => {
    it('annule l’affectation avec un motif', async () => {
      render(<AdminAssignmentsPage />);
      fireEvent.click(
        await screen.findByRole('button', { name: "Annuler l'affectation de Yacine Haddad" }),
      );
      fireEvent.change(screen.getByLabelText(/^Motif de l'annulation/), {
        target: { value: ' Erreur de saisie ' },
      });
      fireEvent.click(screen.getByRole('button', { name: "Confirmer l'annulation" }));

      await findAlert(
        'success',
        "L'affectation de Yacine Haddad au sujet PFE-2027-014 est annulée.",
      );
      expect(api.cancelAssignment).toHaveBeenCalledWith(4, { reason: 'Erreur de saisie' });
      await waitFor(() => expect(api.listAssignments).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(api.listAssignmentChecks).toHaveBeenCalledTimes(2));
      expect(screen.queryByLabelText(/^Motif de l'annulation/)).toBeNull();
    });

    it('place l’erreur du motif sous son champ (VALIDATION_FAILED)', async () => {
      vi.mocked(api.cancelAssignment).mockRejectedValue(
        validationError([{ path: 'reason', message: 'Le motif fait au moins 5 caractères.' }]),
      );
      render(<AdminAssignmentsPage />);
      fireEvent.click(
        await screen.findByRole('button', { name: "Annuler l'affectation de Yacine Haddad" }),
      );
      fireEvent.click(screen.getByRole('button', { name: "Confirmer l'annulation" }));
      await screen.findByText('Le motif fait au moins 5 caractères.');
      expect(screen.getByLabelText(/^Motif de l'annulation/).getAttribute('aria-invalid')).toBe(
        'true',
      );
      expect(screen.getByLabelText(/^Motif de l'annulation/).tagName).toBe('TEXTAREA');
      // Focus sur le champ en erreur, pas sur la page (N-2).
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByLabelText(/^Motif de l'annulation/)),
      );
    });

    it('affiche un refus de l’API (pièces déjà déposées)', async () => {
      vi.mocked(api.cancelAssignment).mockRejectedValue(
        apiError(409, 'RESOURCE_CONFLICT', 'Des pièces sont déjà déposées.'),
      );
      render(<AdminAssignmentsPage />);
      fireEvent.click(
        await screen.findByRole('button', { name: "Annuler l'affectation de Yacine Haddad" }),
      );
      fireEvent.change(screen.getByLabelText(/^Motif de l'annulation/), {
        target: { value: 'Erreur de saisie' },
      });
      fireEvent.click(screen.getByRole('button', { name: "Confirmer l'annulation" }));
      const error = await findAlert('error', 'Des pièces sont déjà déposées.');
      // Focus sur le message de l'API (N-2).
      await waitFor(() => expect(document.activeElement).toBe(error));
    });

    it('pas de bouton quand l’affectation ne peut plus être annulée : la raison (N-3, M-5)', async () => {
      vi.mocked(api.listAssignments).mockResolvedValue(
        pageOf([
          assignmentRow({ cancellationBlocker: 'defense-scheduled' }),
          assignmentRow({
            student: { id: 'etu-0045', firstName: 'Karim', lastName: 'Ouali' },
            assignment: { id: 5, studentId: 'etu-0045', subjectRef: 'PFE-2027-016', projectId: 5 },
            cancellationBlocker: 'documents',
          }),
          assignmentRow({
            student: { id: 'etu-0046', firstName: 'Lina', lastName: 'Mansouri' },
            assignment: { id: 6, studentId: 'etu-0046', subjectRef: 'PFE-2027-017', projectId: 6 },
            cancellationBlocker: null,
          }),
          assignmentRow({
            student: { id: 'etu-0047', firstName: 'Rania', lastName: 'Mebarki' },
            assignment: { id: 7, studentId: 'etu-0047', subjectRef: 'PFE-2027-018', projectId: 7 },
            cancellationBlocker: 'defense-held',
          }),
        ]),
      );
      render(<AdminAssignmentsPage />);
      const [defense, documents, free, held] = await rows();
      expect(within(defense as HTMLElement).queryByRole('button')).toBeNull();
      expect(defense?.querySelector('[data-label="Action"]')?.textContent).toBe(
        'Non annulable\u00a0: soutenance programmée',
      );
      expect(within(documents as HTMLElement).queryByRole('button')).toBeNull();
      expect(documents?.querySelector('[data-label="Action"]')?.textContent).toBe(
        'Non annulable\u00a0: pièces déposées',
      );
      expect(
        within(free as HTMLElement).getByRole('button', {
          name: "Annuler l'affectation de Lina Mansouri",
        }),
      ).toBeTruthy();
      // Soutenance tenue (rapport déposé) : pas « programmée » (M-5).
      expect(within(held as HTMLElement).queryByRole('button')).toBeNull();
      expect(held?.querySelector('[data-label="Action"]')?.textContent).toBe(
        'Non annulable\u00a0: soutenance tenue',
      );
    });

    it('referme le formulaire sans rien annuler', async () => {
      render(<AdminAssignmentsPage />);
      fireEvent.click(
        await screen.findByRole('button', { name: "Annuler l'affectation de Yacine Haddad" }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
      expect(screen.queryByLabelText(/^Motif de l'annulation/)).toBeNull();
      expect(api.cancelAssignment).not.toHaveBeenCalled();
    });

    it('le focus entre dans le panneau à l’ouverture et revient au bouton à la fermeture', async () => {
      render(<AdminAssignmentsPage />);
      const trigger = await screen.findByRole('button', {
        name: "Annuler l'affectation de Yacine Haddad",
      });
      trigger.focus();
      fireEvent.click(trigger);
      const heading = screen.getByRole('heading', {
        name: "Annuler l'affectation de Yacine Haddad",
      });
      expect(document.activeElement).toBe(heading);
      fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
      expect(document.activeElement).toBe(trigger);
    });

    it('après l’annulation, le focus va au message de confirmation', async () => {
      render(<AdminAssignmentsPage />);
      fireEvent.click(
        await screen.findByRole('button', { name: "Annuler l'affectation de Yacine Haddad" }),
      );
      fireEvent.change(screen.getByLabelText(/^Motif de l'annulation/), {
        target: { value: 'Erreur de saisie' },
      });
      fireEvent.click(screen.getByRole('button', { name: "Confirmer l'annulation" }));
      const done = await findAlert('success', "L'affectation de Yacine Haddad");
      await waitFor(() => {
        expect(document.activeElement).not.toBe(document.body);
        expect(document.activeElement?.contains(done)).toBe(true);
      });
    });
  });
});
