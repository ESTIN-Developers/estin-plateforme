import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import {
  apiError,
  defense,
  findAlert,
  project,
  projectDocument,
  validationError,
} from '../../testing/fixtures';
import { TeacherDefensePage } from './defense-page';

vi.mock('../../api');

beforeEach(() => {
  vi.mocked(api.getDefense).mockResolvedValue(defense());
  vi.mocked(api.getProject).mockResolvedValue(
    project({
      complete: true,
      missingDocuments: [],
      documents: [
        projectDocument(),
        projectDocument({ id: 32, type: 'thesis', fileName: 'PFE-2027-014_memoire_v1.pdf' }),
      ],
    }),
  );
  vi.mocked(api.uploadDefenseReport).mockResolvedValue(
    defense({ status: 'report-filed', decision: 'passed' }),
  );
  vi.mocked(api.downloadDocument).mockResolvedValue(undefined);
});

const renderPage = (ref = 'S-0412') => render(<TeacherDefensePage params={{ ref }} />);

function choosePdf() {
  const input = screen.getByLabelText(/^Rapport de soutenance signé/);
  const file = new File(['%PDF-1.7'], 'rapport.pdf', { type: 'application/pdf' });
  fireEvent.change(input, { target: { files: [file] } });
  return { input, file };
}

describe('soutenance où siège l’enseignant', () => {
  it('affiche le titre, la soutenance, le jury et les pièces', async () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Soutenance S-0412');
    const summary = await screen.findByRole('table', { name: 'Soutenance' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Soutenance de Yacine Haddad',
    );
    expect(within(summary).getByText('Date').closest('tr')?.textContent).toContain(
      '15/06/2026 de 09:00 à 10:00',
    );
    expect(within(summary).getByText('Mon rôle').closest('tr')?.textContent).toContain('Président');
    const jury = within(screen.getByRole('table', { name: 'Jury de soutenance' }))
      .getAllByRole('row')
      .slice(1);
    expect(jury.map((row) => row.textContent)).toEqual([
      'PrésidentNadia Ouali',
      'Examinateur—',
      'EncadrantSamia Belkacem',
    ]);
    const documents = await screen.findByRole('table', { name: 'Pièces du dossier' });
    expect(within(documents).getAllByRole('row')).toHaveLength(3);
    expect(api.getDefense).toHaveBeenCalledWith('S-0412');
    expect(api.getProject).toHaveBeenCalledWith(7);
  });

  describe('dépôt du rapport par le président', () => {
    it('dépose le rapport avec la décision et la note', async () => {
      renderPage();
      await screen.findByRole('heading', { name: 'Rapport de soutenance' });
      fireEvent.click(screen.getByLabelText('Admis avec corrections'));
      fireEvent.change(screen.getByLabelText(/^Note sur 20/), { target: { value: ' 15,5 ' } });
      const { file } = choosePdf();
      fireEvent.click(screen.getByRole('button', { name: 'Déposer le rapport' }));

      const filed = await findAlert('success', 'Le rapport de soutenance est enregistré.');
      expect(api.uploadDefenseReport).toHaveBeenCalledWith('S-0412', {
        decision: 'passed-with-corrections',
        grade: '15,5',
        file,
      });
      await waitFor(() => expect(api.getDefense).toHaveBeenCalledTimes(2));
      // Focus sur la confirmation (N-2).
      await waitFor(() => expect(document.activeElement).toBe(filed));
    });

    it('vide le fichier après un dépôt réussi : pas de seconde version par un second clic', async () => {
      renderPage();
      await screen.findByRole('heading', { name: 'Rapport de soutenance' });
      fireEvent.click(screen.getByLabelText('Admis'));
      choosePdf();
      fireEvent.click(screen.getByRole('button', { name: 'Déposer le rapport' }));
      await findAlert('success', 'Le rapport de soutenance est enregistré.');

      fireEvent.click(screen.getByRole('button', { name: 'Déposer le rapport' }));
      await screen.findByText('Choisissez le fichier PDF à déposer.');
      expect(api.uploadDefenseReport).toHaveBeenCalledTimes(1);
    });

    it('n’envoie pas de note laissée vide', async () => {
      renderPage();
      await screen.findByRole('heading', { name: 'Rapport de soutenance' });
      fireEvent.click(screen.getByLabelText('Admis'));
      const { file } = choosePdf();
      fireEvent.click(screen.getByRole('button', { name: 'Déposer le rapport' }));
      await findAlert('success', 'Le rapport de soutenance est enregistré.');
      expect(api.uploadDefenseReport).toHaveBeenCalledWith('S-0412', { decision: 'passed', file });
    });

    it('affiche sous le champ l’erreur VALIDATION_FAILED de la note', async () => {
      vi.mocked(api.uploadDefenseReport).mockRejectedValue(
        validationError([{ path: 'grade', message: 'La note va de 0 à 20.' }]),
      );
      renderPage();
      await screen.findByRole('heading', { name: 'Rapport de soutenance' });
      fireEvent.click(screen.getByLabelText('Admis'));
      fireEvent.change(screen.getByLabelText(/^Note sur 20/), { target: { value: '25' } });
      choosePdf();
      fireEvent.click(screen.getByRole('button', { name: 'Déposer le rapport' }));

      await screen.findByText('La note va de 0 à 20.');
      expect(screen.getByLabelText(/^Note sur 20/).getAttribute('aria-invalid')).toBe('true');
      expect(document.querySelector('[data-tone="error"]')).toBeNull();
      // Focus sur le champ en erreur (N-2).
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByLabelText(/^Note sur 20/)),
      );
    });

    it('demande le fichier avant tout envoi', async () => {
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Déposer le rapport' }));
      await screen.findByText('Choisissez le fichier PDF à déposer.');
      expect(api.uploadDefenseReport).not.toHaveBeenCalled();
    });

    it('affiche dans une alerte une autre erreur de l’API', async () => {
      vi.mocked(api.uploadDefenseReport).mockRejectedValue(
        apiError(409, 'RESOURCE_CONFLICT', "La soutenance n'a pas encore commencé."),
      );
      renderPage();
      await screen.findByRole('heading', { name: 'Rapport de soutenance' });
      fireEvent.click(screen.getByLabelText('Admis'));
      choosePdf();
      fireEvent.click(screen.getByRole('button', { name: 'Déposer le rapport' }));
      const refused = await findAlert('error', "La soutenance n'a pas encore commencé.");
      // Focus sur le message de l'API (N-2).
      await waitFor(() => expect(document.activeElement).toBe(refused));
    });

    it('ne présélectionne aucune décision et la demande avant tout envoi', async () => {
      renderPage();
      await screen.findByRole('heading', { name: 'Rapport de soutenance' });
      const decisions = screen.getAllByRole<HTMLInputElement>('radio');
      expect(decisions.length).toBeGreaterThan(1);
      expect(decisions.some((radio) => radio.checked)).toBe(false);
      choosePdf();
      fireEvent.click(screen.getByRole('button', { name: 'Déposer le rapport' }));
      await screen.findByText('Choisissez la décision du jury.');
      expect(api.uploadDefenseReport).not.toHaveBeenCalled();
      // Focus sur la décision qui porte l'erreur du groupe (N-2).
      await waitFor(() =>
        expect(decisions.find((radio) => radio === document.activeElement)).toBeDefined(),
      );
      expect(document.activeElement?.getAttribute('aria-invalid')).toBe('true');
    });

    it('avant le début de la soutenance : formulaire désactivé, avec la date d’ouverture', async () => {
      vi.mocked(api.getDefense).mockResolvedValue(
        defense({ start: '2099-06-15T08:00:00Z', end: '2099-06-15T09:00:00Z' }),
      );
      renderPage();
      const notice = await findAlert(
        'info',
        'Le rapport se dépose à partir du début de la soutenance',
      );
      expect(notice.textContent).toContain('15/06/2099 à 09:00');
      const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Déposer le rapport' });
      expect(button.disabled).toBe(true);
      expect(screen.getAllByRole<HTMLInputElement>('radio').every((radio) => radio.disabled)).toBe(
        true,
      );
      expect(
        (screen.getByLabelText(/^Rapport de soutenance signé/) as HTMLInputElement).disabled,
      ).toBe(true);
      fireEvent.click(button);
      expect(api.uploadDefenseReport).not.toHaveBeenCalled();
    });

    it('remplace un rapport déjà déposé, décision et note reprises', async () => {
      vi.mocked(api.getDefense).mockResolvedValue(
        defense({ status: 'report-filed', decision: 'passed-with-corrections', grade: 15.5 }),
      );
      renderPage();
      const summary = await screen.findByRole('table', { name: 'Soutenance' });
      expect(within(summary).getByText('Décision').closest('tr')?.textContent).toContain(
        'Admis avec corrections, 15,5 sur 20',
      );
      expect(screen.getByRole('button', { name: 'Remplacer le rapport' })).toBeTruthy();
      expect((screen.getByLabelText('Admis avec corrections') as HTMLInputElement).checked).toBe(
        true,
      );
      expect((screen.getByLabelText(/^Note sur 20/) as HTMLInputElement).value).toBe('15,5');
    });
  });

  it('laisse le dépôt du rapport au président', async () => {
    vi.mocked(api.getDefense).mockResolvedValue(defense({ myRole: 'examiner' }));
    renderPage();
    await findAlert('info', 'Le rapport est déposé par le président du jury, Nadia Ouali.');
    expect(screen.queryByRole('button', { name: 'Déposer le rapport' })).toBeNull();
  });

  it('ne propose plus de dépôt pour un dossier archivé', async () => {
    vi.mocked(api.getDefense).mockResolvedValue(
      defense({ status: 'archived', decision: 'passed', grade: 16 }),
    );
    renderPage();
    await findAlert('info', 'Le dossier est archivé');
    expect(screen.queryByRole('button', { name: /rapport/ })).toBeNull();
  });

  it('affiche la soutenance même si les pièces sont indisponibles', async () => {
    vi.mocked(api.getProject).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Pièces momentanément indisponibles.'),
    );
    renderPage();
    await screen.findByRole('table', { name: 'Soutenance' });
    const alert = await findAlert('error', 'Pièces momentanément indisponibles.');
    expect(alert.textContent).toContain('Pièces indisponibles');
    expect(screen.getByRole('button', { name: 'Déposer le rapport' })).toBeTruthy();
  });

  it('affiche l’erreur de l’API dans une alerte', async () => {
    vi.mocked(api.getDefense).mockRejectedValue(
      apiError(404, 'RESOURCE_NOT_FOUND', 'Cette soutenance est introuvable.'),
    );
    renderPage();
    await findAlert('error', 'Cette soutenance est introuvable.');
  });
});
