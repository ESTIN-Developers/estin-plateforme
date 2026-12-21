import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import { navigateTo } from '../../navigation';
import {
  apiError,
  defense,
  findAlert,
  project,
  projectDocument,
  staff,
  validationError,
} from '../../testing/fixtures';
import { AdminDefensePage } from './defense-page';

vi.mock('../../api');
vi.mock('../../navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../navigation')>()),
  navigateTo: vi.fn(),
}));

const REF = 'S-0412';
/** Soutenance à venir (le rapport ne peut pas encore être déposé). */
const upcoming = defense({ start: '2099-06-15T08:00:00Z', end: '2099-06-15T09:00:00Z' });
/** Soutenance passée, sans rapport. */
const held = defense();
const filed = defense({ status: 'report-filed', decision: 'passed', grade: 15.5 });

beforeEach(() => {
  vi.mocked(api.getDefense).mockResolvedValue(upcoming);
  vi.mocked(api.getProject).mockResolvedValue(
    project({
      documents: [
        projectDocument({
          id: 40,
          type: 'defense-report',
          fileName: 'PFE-2027-014_rapport-soutenance_v1.pdf',
          uploadedBy: staff,
        }),
      ],
    }),
  );
  vi.mocked(api.cancelDefense).mockResolvedValue(undefined);
  vi.mocked(api.archiveDefense).mockResolvedValue(defense({ status: 'archived' }));
  vi.mocked(api.uploadDefenseReport).mockResolvedValue(filed);
  vi.mocked(navigateTo).mockReset();
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

const renderPage = () => render(<AdminDefensePage params={{ ref: REF }} />);

function chooseFile(label: RegExp) {
  const input = screen.getByLabelText(label) as HTMLInputElement;
  const file = new File(['%PDF-1.7'], 'rapport.pdf', { type: 'application/pdf' });
  fireEvent.change(input, { target: { files: [file] } });
  return file;
}

describe('soutenance (scolarité)', () => {
  it('affiche la soutenance, son jury et les pièces du dossier', async () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(`Soutenance ${REF}`);
    await screen.findByRole('heading', { level: 1, name: 'Soutenance de Yacine Haddad' });
    const summary = screen.getByRole('table', { name: 'Soutenance' });
    expect(summary.textContent).toContain('15/06/2099 de 09:00 à 10:00');
    expect(summary.textContent).toContain('Salle C101');
    expect(summary.textContent).toContain('Programmée');
    const jury = screen.getByRole('table', { name: 'Jury de soutenance' });
    expect(within(jury).getAllByRole('row')).toHaveLength(4);
    // Pièce déposée par le personnel administratif : son identifiant.
    const documents = screen.getByRole('table', { name: 'Pièces du dossier' });
    expect(documents.textContent).toContain('adm-0001');
    expect(api.getProject).toHaveBeenCalledWith(7);
  });

  it('affiche l’erreur de l’API dans une alerte', async () => {
    vi.mocked(api.getDefense).mockRejectedValue(
      apiError(404, 'RESOURCE_NOT_FOUND', "Cette soutenance n'existe pas."),
    );
    renderPage();
    await findAlert('error', "Cette soutenance n'existe pas.");
  });

  it('garde la soutenance si le dossier est indisponible', async () => {
    vi.mocked(api.getProject).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Dossier momentanément indisponible.'),
    );
    renderPage();
    const alert = await findAlert('error', 'Dossier momentanément indisponible.');
    expect(alert.textContent).toContain('Pièces indisponibles');
    expect(screen.getByRole('table', { name: 'Soutenance' })).toBeTruthy();
  });

  it('confirme une soutenance programmée (adresse ?programmee=1)', async () => {
    window.history.replaceState(null, '', `/pfe/administration/soutenances/${REF}?programmee=1`);
    renderPage();
    const alert = await findAlert('success', 'Soutenance programmée');
    expect(alert.textContent).toContain(
      'Yacine Haddad soutient le 15/06/2099 de 09:00 à 10:00 (Salle C101).',
    );
    // Arrivée sur la page après l'enregistrement : le focus est sur la confirmation (N-2).
    await waitFor(() => expect(document.activeElement).toBe(alert));
  });

  it('confirme un déplacement (adresse ?deplacee=1), focus sur la confirmation', async () => {
    window.history.replaceState(null, '', `/pfe/administration/soutenances/${REF}?deplacee=1`);
    renderPage();
    const alert = await findAlert('success', 'Soutenance déplacée');
    await waitFor(() => expect(document.activeElement).toBe(alert));
  });

  describe('soutenance à venir', () => {
    it('mène au déplacement de la soutenance', async () => {
      renderPage();
      const link = await screen.findByRole('link', { name: 'Déplacer ou changer le jury' });
      expect(link.getAttribute('href')).toBe('/pfe/administration/soutenances/programmer/7');
      expect(screen.queryByLabelText(/^Rapport de soutenance signé/)).toBeNull();
    });

    it('annule la soutenance avec un motif', async () => {
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Annuler la soutenance' }));
      fireEvent.change(screen.getByLabelText(/^Motif de l'annulation/), {
        target: { value: ' Jury indisponible ' },
      });
      fireEvent.click(screen.getByRole('button', { name: "Confirmer l'annulation" }));
      await waitFor(() =>
        expect(navigateTo).toHaveBeenCalledWith('/pfe/administration/soutenances?annulee=S-0412'),
      );
      expect(api.cancelDefense).toHaveBeenCalledWith(REF, { reason: 'Jury indisponible' });
    });

    it('« Annuler la soutenance » : focus sur le titre du formulaire, puis rendu au bouton (N3-2)', async () => {
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Annuler la soutenance' }));
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { level: 3, name: 'Annuler la soutenance de Yacine Haddad' }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Annuler la soutenance' }),
      );
    });

    it('place l’erreur du motif sous son champ (VALIDATION_FAILED)', async () => {
      vi.mocked(api.cancelDefense).mockRejectedValue(
        validationError([{ path: 'reason', message: 'Le motif fait au moins 5 caractères.' }]),
      );
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Annuler la soutenance' }));
      fireEvent.click(screen.getByRole('button', { name: "Confirmer l'annulation" }));
      await screen.findByText('Le motif fait au moins 5 caractères.');
      expect(screen.getByLabelText(/^Motif de l'annulation/).getAttribute('aria-invalid')).toBe(
        'true',
      );
      expect(screen.getByLabelText(/^Motif de l'annulation/).tagName).toBe('TEXTAREA');
      expect(navigateTo).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByLabelText(/^Motif de l'annulation/)),
      );
    });

    it('annulation refusée par l’API : focus sur le message (N-2)', async () => {
      vi.mocked(api.cancelDefense).mockRejectedValue(
        apiError(403, 'FORBIDDEN', "Vous n'avez pas les droits nécessaires pour cette action."),
      );
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Annuler la soutenance' }));
      fireEvent.change(screen.getByLabelText(/^Motif de l'annulation/), {
        target: { value: 'Jury indisponible' },
      });
      fireEvent.click(screen.getByRole('button', { name: "Confirmer l'annulation" }));
      const error = await findAlert('error', "Vous n'avez pas les droits nécessaires");
      await waitFor(() => expect(document.activeElement).toBe(error));
    });
  });

  describe('soutenance passée sans rapport', () => {
    it('dépose le rapport à la place du président', async () => {
      vi.mocked(api.getDefense).mockResolvedValueOnce(held).mockResolvedValue(filed);
      renderPage();
      await screen.findByRole('form', { name: 'Déposer le rapport de la soutenance S-0412' });
      fireEvent.click(screen.getByLabelText('Admis avec corrections'));
      fireEvent.change(screen.getByLabelText(/^Note sur 20/), { target: { value: '15,5' } });
      const file = chooseFile(/^Rapport de soutenance signé/);
      fireEvent.click(screen.getByRole('button', { name: 'Déposer le rapport' }));

      const done = await findAlert('success', 'Le rapport de soutenance est enregistré');
      await waitFor(() => expect(document.activeElement).toBe(done));
      expect(api.uploadDefenseReport).toHaveBeenCalledWith(REF, {
        decision: 'passed-with-corrections',
        grade: '15,5',
        file,
      });
      await waitFor(() => expect(api.getDefense).toHaveBeenCalledTimes(2));
    });

    it('place l’erreur de la note sous son champ (VALIDATION_FAILED)', async () => {
      vi.mocked(api.getDefense).mockResolvedValue(held);
      vi.mocked(api.uploadDefenseReport).mockRejectedValue(
        validationError([{ path: 'grade', message: 'La note est comprise entre 0 et 20.' }]),
      );
      renderPage();
      await screen.findByRole('form', { name: 'Déposer le rapport de la soutenance S-0412' });
      fireEvent.click(screen.getByLabelText('Admis'));
      chooseFile(/^Rapport de soutenance signé/);
      fireEvent.click(screen.getByRole('button', { name: 'Déposer le rapport' }));
      await screen.findByText('La note est comprise entre 0 et 20.');
      expect(screen.getByLabelText(/^Note sur 20/).getAttribute('aria-invalid')).toBe('true');
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByLabelText(/^Note sur 20/)),
      );
    });
  });

  describe('rapport déposé', () => {
    it('archive le dossier après confirmation', async () => {
      vi.mocked(api.getDefense)
        .mockResolvedValueOnce(filed)
        .mockResolvedValue(defense({ status: 'archived', decision: 'passed', grade: 15.5 }));
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Archiver le dossier' }));
      await findAlert('warning', 'Archiver le dossier de Yacine Haddad\u202f?');
      fireEvent.click(screen.getByRole('button', { name: "Confirmer l'archivage" }));
      const done = await findAlert('success', 'Le dossier est archivé.');
      await waitFor(() => expect(document.activeElement).toBe(done));
      expect(api.archiveDefense).toHaveBeenCalledWith(REF);
      await findAlert('info', 'Dossier archivé');
    });

    it('affiche le refus de l’archivage', async () => {
      vi.mocked(api.getDefense).mockResolvedValue(filed);
      vi.mocked(api.archiveDefense).mockRejectedValue(
        apiError(409, 'RESOURCE_CONFLICT', 'Le dossier est déjà archivé.'),
      );
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Archiver le dossier' }));
      fireEvent.click(screen.getByRole('button', { name: "Confirmer l'archivage" }));
      const error = await findAlert('error', 'Le dossier est déjà archivé.');
      await waitFor(() => expect(document.activeElement).toBe(error));
    });
  });

  it('n’offre plus aucune action sur un dossier archivé', async () => {
    vi.mocked(api.getDefense).mockResolvedValue(defense({ status: 'archived' }));
    renderPage();
    await findAlert('info', 'Dossier archivé');
    expect(screen.queryByRole('button', { name: /Archiver|Annuler|Déposer/ })).toBeNull();
  });
});
