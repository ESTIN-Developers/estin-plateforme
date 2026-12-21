import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import {
  apiError,
  campaign,
  defense,
  findAlert,
  project,
  projectDocument,
  student,
  validationError,
} from '../../testing/fixtures';
import { TeacherSupervisedProjectPage } from './supervised-project-page';

vi.mock('../../api');

// Case obligatoire : son libellé se termine par « (obligatoire) ».
const ATTESTATION =
  /^J'atteste que le travail de Yacine Haddad est suffisamment avancé pour être soutenu/;

const thesis = projectDocument({
  id: 32,
  type: 'thesis',
  fileName: 'PFE-2027-014_memoire_v1.pdf',
  uploadedBy: { ...student, firstName: null, lastName: null },
});

const withoutAuthorization = project({
  documents: [],
  missingDocuments: ['authorization', 'thesis', 'plagiarism-report'],
});

beforeEach(() => {
  vi.mocked(api.getProject).mockResolvedValue(
    project({ documents: [projectDocument(), thesis], missingDocuments: ['plagiarism-report'] }),
  );
  vi.mocked(api.getCurrentCampaign).mockResolvedValue(campaign());
  vi.mocked(api.uploadProjectDocument).mockResolvedValue(projectDocument({ version: 2 }));
  vi.mocked(api.downloadDocument).mockResolvedValue(undefined);
});

const renderPage = (id = '7') => render(<TeacherSupervisedProjectPage params={{ id }} />);

function choosePdf() {
  const input = screen.getByLabelText(/^Autorisation signée/);
  const file = new File(['%PDF-1.7'], 'autorisation.pdf', { type: 'application/pdf' });
  fireEvent.change(input, { target: { files: [file] } });
  return { input, file };
}

describe('dossier d’un étudiant encadré', () => {
  it('affiche le titre, le dossier et ses pièces', async () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Dossier encadré');
    const table = await screen.findByRole('table', { name: 'Pièces du dossier' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Dossier de Yacine Haddad');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain('Autorisation de soutenance');
    expect(rows[0]?.textContent).toContain('Samia Belkacem');
    // Étudiant sans nom dans le référentiel : « — » pour l'enseignant.
    expect(rows[1]?.textContent).toContain('—');
    expect(rows[1]?.textContent).not.toContain('etu-0042');

    const summary = screen.getByRole('table', { name: 'Dossier encadré' });
    expect(within(summary).getByText('État du dossier').closest('tr')?.textContent).toContain(
      'Rapport de plagiat',
    );
    expect(api.getProject).toHaveBeenCalledWith(7);
    await findAlert('info', "L'étudiant doit encore déposer\u00a0: rapport de plagiat.");
  });

  it('soutenance : « Pas encore possible » tant que le dossier est incomplet, comme la liste', async () => {
    renderPage();
    const summary = await screen.findByRole('table', { name: 'Dossier encadré' });
    const row = within(summary).getByText('Soutenance').closest('tr');
    expect(row?.textContent).toContain('Pas encore possible');
    expect(row?.textContent).not.toContain('À programmer');
  });

  it('dépose l’autorisation de soutenance avec l’attestation', async () => {
    vi.mocked(api.getProject).mockResolvedValue(withoutAuthorization);
    vi.mocked(api.uploadProjectDocument).mockResolvedValue(projectDocument());
    renderPage();
    await screen.findByRole('heading', { name: 'Autorisation de soutenance' });
    const { file } = choosePdf();
    fireEvent.click(screen.getByLabelText(ATTESTATION));
    fireEvent.click(screen.getByRole('button', { name: "Déposer l'autorisation" }));

    const done = await findAlert(
      'success',
      "L'autorisation de soutenance de Yacine Haddad est enregistrée (version 1).",
    );
    expect(api.uploadProjectDocument).toHaveBeenCalledWith(7, {
      type: 'authorization',
      file,
      attestation: true,
    });
    await waitFor(() => expect(api.getProject).toHaveBeenCalledTimes(2));
    // Focus sur la confirmation, en tête de page (N-2).
    await waitFor(() => expect(document.activeElement).toBe(done));
  });

  it('demande le fichier et l’attestation avant tout envoi', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: "Remplacer l'autorisation" }));
    await screen.findByText('Choisissez le fichier PDF à déposer.');
    expect(screen.getByText("Cochez l'attestation pour déposer l'autorisation.")).toBeTruthy();
    expect(screen.getByLabelText(ATTESTATION).getAttribute('aria-invalid')).toBe('true');
    expect(api.uploadProjectDocument).not.toHaveBeenCalled();
  });

  it('affiche sous le champ l’erreur VALIDATION_FAILED du fichier', async () => {
    vi.mocked(api.uploadProjectDocument).mockRejectedValue(
      validationError([{ path: 'file', message: 'Le fichier doit être un PDF.' }]),
    );
    renderPage();
    await screen.findByRole('button', { name: "Remplacer l'autorisation" });
    const { input } = choosePdf();
    fireEvent.click(screen.getByLabelText(ATTESTATION));
    fireEvent.click(screen.getByRole('button', { name: "Remplacer l'autorisation" }));

    await screen.findByText('Le fichier doit être un PDF.');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
    // Focus sur le champ du fichier (N-2).
    await waitFor(() => expect(document.activeElement).toBe(input));
  });

  it('affiche dans une alerte une erreur de dépôt', async () => {
    vi.mocked(api.uploadProjectDocument).mockRejectedValue(
      apiError(409, 'RESOURCE_CONFLICT', 'La campagne n’autorise pas le remplacement des pièces.'),
    );
    renderPage();
    await screen.findByRole('button', { name: "Remplacer l'autorisation" });
    choosePdf();
    fireEvent.click(screen.getByLabelText(ATTESTATION));
    fireEvent.click(screen.getByRole('button', { name: "Remplacer l'autorisation" }));
    const refused = await findAlert(
      'error',
      'La campagne n’autorise pas le remplacement des pièces.',
    );
    // Focus sur le message de l'API (N-2).
    await waitFor(() => expect(document.activeElement).toBe(refused));
  });

  it('ne propose plus de dépôt une fois la soutenance programmée', async () => {
    vi.mocked(api.getProject).mockResolvedValue(
      project({
        complete: true,
        missingDocuments: [],
        defenseRef: 'S-0412',
        defense: defense({
          start: '2027-06-15T08:00:00Z',
          end: '2027-06-15T09:00:00Z',
          remarks: 'Même salle que la soutenance S-0411.',
        }),
      }),
    );
    renderPage();
    const notice = await findAlert('info', 'Soutenance programmée le 15/06/2027 de 09:00 à 10:00');
    // La cote des observations ne se coupe pas (M-1) ; celle du lien non plus.
    expect([...notice.querySelectorAll('.nobr')].map((element) => element.textContent)).toEqual([
      'S-0411',
      'S-0412',
    ]);
    const jury = screen.getByRole('table', { name: 'Jury de soutenance' });
    expect(within(jury).getAllByRole('row')).toHaveLength(4);
    expect(
      screen.queryByRole('button', { name: /^(Déposer|Remplacer) l'autorisation/ }),
    ).toBeNull();
  });

  it('ne propose pas de remplacer l’autorisation si la campagne l’interdit', async () => {
    vi.mocked(api.getCurrentCampaign).mockResolvedValue(
      campaign({ documentReplacementAllowed: false }),
    );
    renderPage();
    await screen.findByRole('table', { name: 'Pièces du dossier' });
    expect(screen.queryByRole('button', { name: "Remplacer l'autorisation" })).toBeNull();
  });

  it('garde le dépôt si la campagne est indisponible', async () => {
    vi.mocked(api.getCurrentCampaign).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Indisponible.'),
    );
    vi.mocked(api.getProject).mockResolvedValue(withoutAuthorization);
    renderPage();
    expect(await screen.findByRole('button', { name: "Déposer l'autorisation" })).toBeTruthy();
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
  });

  it('télécharge une pièce', async () => {
    renderPage();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Télécharger PFE-2027-014_memoire_v1.pdf' }),
    );
    await waitFor(() => expect(api.downloadDocument).toHaveBeenCalledWith(32));
  });

  it('refuse un identifiant de dossier mal formé sans appeler l’API', async () => {
    renderPage('abc');
    await findAlert('error', "Ce dossier n'existe pas.");
    expect(api.getProject).not.toHaveBeenCalled();
  });

  it('affiche l’erreur de l’API dans une alerte', async () => {
    vi.mocked(api.getProject).mockRejectedValue(
      apiError(404, 'RESOURCE_NOT_FOUND', 'Ce dossier est introuvable.'),
    );
    renderPage();
    await findAlert('error', 'Ce dossier est introuvable.');
  });
});
