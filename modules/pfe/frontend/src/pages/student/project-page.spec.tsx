import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import {
  apiError,
  findAlert,
  project,
  projectDocument,
  student,
  teacher,
  unnamedTeacher,
  validationError,
} from '../../testing/fixtures';
import { StudentProjectPage } from './project-page';

vi.mock('../../api');

const campaign = {
  id: 3,
  year: 2027,
  status: 'open' as const,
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

const thesis = projectDocument({
  id: 32,
  type: 'thesis',
  fileName: 'PFE-2027-014_memoire_v1.pdf',
  uploadedBy: student,
  size: 4_928_307,
});

beforeEach(() => {
  vi.mocked(api.getMyProject).mockResolvedValue({
    project: project({
      documents: [projectDocument(), thesis],
      missingDocuments: ['plagiarism-report'],
    }),
  });
  vi.mocked(api.getCurrentCampaign).mockResolvedValue(campaign);
  vi.mocked(api.uploadProjectDocument).mockResolvedValue(
    projectDocument({
      id: 40,
      type: 'plagiarism-report',
      fileName: 'PFE-2027-014_rapport-plagiat_v1.pdf',
    }),
  );
  vi.mocked(api.downloadDocument).mockResolvedValue(undefined);
});

function choosePdf(label: RegExp) {
  const input = screen.getByLabelText(label);
  const file = new File(['%PDF-1.7'], 'rapport.pdf', { type: 'application/pdf' });
  fireEvent.change(input, { target: { files: [file] } });
  return { input, file };
}

describe('dossier du PFE de l’étudiant', () => {
  it('affiche le titre, le dossier et ses pièces', async () => {
    render(<StudentProjectPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Mon PFE');

    const table = await screen.findByRole('table', { name: 'Pièces du dossier' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain('Autorisation de soutenance');
    expect(rows[0]?.textContent).toContain('Samia Belkacem');
    expect(rows[1]?.textContent).toContain('PFE-2027-014_memoire_v1.pdf');
    expect(rows[1]?.textContent).toContain('Yacine Haddad');
    expect(rows[1]?.textContent).toContain('4,7 Mo');

    const summary = screen.getByRole('table', { name: 'Mon dossier' });
    expect(within(summary).getByText('Encadrant').closest('tr')?.textContent).toContain(
      'Samia Belkacem',
    );
    await findAlert('info', 'Rapport de plagiat');
  });

  it('montre « — » pour un encadrant sans nom et l’identifiant d’un étudiant sans nom', async () => {
    vi.mocked(api.getMyProject).mockResolvedValue({
      project: project({
        supervisor: unnamedTeacher,
        documents: [
          projectDocument({ uploadedBy: unnamedTeacher }),
          { ...thesis, uploadedBy: { id: 'etu-0042', firstName: null, lastName: null } },
        ],
      }),
    });
    render(<StudentProjectPage />);
    const table = await screen.findByRole('table', { name: 'Pièces du dossier' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows[0]?.textContent).toContain('—');
    expect(rows[1]?.textContent).toContain('etu-0042');
    const summary = screen.getByRole('table', { name: 'Mon dossier' });
    expect(within(summary).getByText('Encadrant').closest('tr')?.textContent).toContain('—');
  });

  it('invite à parcourir les sujets sans affectation', async () => {
    vi.mocked(api.getMyProject).mockResolvedValue({ project: null });
    render(<StudentProjectPage />);
    const alert = await findAlert('info', "Vous n'êtes affecté à aucun sujet");
    expect(
      within(alert).getByRole('link', { name: 'Parcourir les sujets' }).getAttribute('href'),
    ).toBe('/pfe/etudiant/sujets');
    // Texte neutre, vrai aussi pour un étudiant qui n'est pas en dernière année (R46).
    expect(alert.textContent).toContain('réservées aux étudiants de dernière année (3CS)');
  });

  it('dépose le rapport de plagiat', async () => {
    render(<StudentProjectPage />);
    await screen.findByRole('table', { name: 'Pièces du dossier' });
    const { file } = choosePdf(/^Rapport de plagiat/);
    fireEvent.click(screen.getByRole('button', { name: 'Déposer le rapport de plagiat' }));

    const done = await findAlert('success', 'Le rapport de plagiat est enregistré');
    expect(api.uploadProjectDocument).toHaveBeenCalledWith(7, { type: 'plagiarism-report', file });
    // Focus sur la confirmation, en tête de page (N-2), y compris après le rechargement.
    await waitFor(() => expect(document.activeElement).toBe(done));
    await waitFor(() => expect(api.getMyProject).toHaveBeenCalledTimes(2));
  });

  it('affiche sous le champ l’erreur VALIDATION_FAILED du fichier', async () => {
    vi.mocked(api.uploadProjectDocument).mockRejectedValue(
      validationError([{ path: 'file', message: 'Le fichier doit être un PDF.' }]),
    );
    render(<StudentProjectPage />);
    await screen.findByRole('table', { name: 'Pièces du dossier' });
    const { input } = choosePdf(/^Rapport de plagiat/);
    fireEvent.click(screen.getByRole('button', { name: 'Déposer le rapport de plagiat' }));

    await screen.findByText('Le fichier doit être un PDF.');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
    // Focus sur le champ du fichier (N-2).
    await waitFor(() => expect(document.activeElement).toBe(input));
  });

  it('demande un fichier avant tout envoi', async () => {
    render(<StudentProjectPage />);
    await screen.findByRole('table', { name: 'Pièces du dossier' });
    fireEvent.click(screen.getByRole('button', { name: 'Déposer le rapport de plagiat' }));
    await screen.findByText('Choisissez le fichier PDF à déposer.');
    expect(api.uploadProjectDocument).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText(/^Rapport de plagiat/)),
    );
  });

  it('affiche dans une alerte une erreur de dépôt', async () => {
    vi.mocked(api.uploadProjectDocument).mockRejectedValue(
      apiError(
        409,
        'RESOURCE_CONFLICT',
        'La soutenance est programmée : les pièces ne changent plus.',
      ),
    );
    render(<StudentProjectPage />);
    await screen.findByRole('table', { name: 'Pièces du dossier' });
    choosePdf(/^Rapport de plagiat/);
    fireEvent.click(screen.getByRole('button', { name: 'Déposer le rapport de plagiat' }));
    const refused = await findAlert(
      'error',
      'La soutenance est programmée : les pièces ne changent plus.',
    );
    // Focus sur le message de l'API (N-2).
    await waitFor(() => expect(document.activeElement).toBe(refused));
  });

  it('télécharge une pièce', async () => {
    render(<StudentProjectPage />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Télécharger PFE-2027-014_memoire_v1.pdf' }),
    );
    await waitFor(() => expect(api.downloadDocument).toHaveBeenCalledWith(32));
  });

  it('montre la soutenance programmée et son jury', async () => {
    vi.mocked(api.getMyProject).mockResolvedValue({
      project: project({
        complete: true,
        missingDocuments: [],
        documents: [projectDocument(), thesis],
        defenseRef: 'S-0412',
        defense: {
          ref: 'S-0412',
          status: 'scheduled',
          projectId: 7,
          start: '2027-06-15T08:00:00Z',
          end: '2027-06-15T09:00:00Z',
          room: { id: 'sal-c101', label: 'Salle C101' },
          remarks: 'Même salle que la soutenance S-0411.',
          jury: [
            {
              ...teacher,
              id: 'ens-0002',
              firstName: 'Nadia',
              lastName: 'Ouali',
              role: 'president',
            },
            { ...unnamedTeacher, role: 'examiner' },
            { ...teacher, role: 'supervisor' },
          ],
        },
      }),
    });
    render(<StudentProjectPage />);
    const notice = await findAlert('info', 'Soutenance programmée le 15/06/2027 de 09:00 à 10:00');
    // La cote des observations ne se coupe pas (M-1).
    expect(notice.textContent).toContain(
      'Observations\u00a0: Même salle que la soutenance S-0411.',
    );
    expect([...notice.querySelectorAll('.nobr')].map((element) => element.textContent)).toEqual([
      'S-0411',
    ]);
    const jury = screen.getByRole('table', { name: 'Jury de soutenance' });
    expect(within(jury).getByText('Président').closest('tr')?.textContent).toContain('Nadia Ouali');
    expect(within(jury).getByText('Examinateur').closest('tr')?.textContent).toContain('—');
    expect(screen.queryByRole('button', { name: /^Déposer/ })).toBeNull();
  });

  it('affiche l’erreur de chargement dans une alerte', async () => {
    vi.mocked(api.getMyProject).mockRejectedValue(
      apiError(403, 'AUTH_FORBIDDEN', 'Cette page est réservée aux étudiants.'),
    );
    render(<StudentProjectPage />);
    await findAlert('error', 'Cette page est réservée aux étudiants.');
  });

  it('efface l’erreur d’un téléchargement quand le suivant aboutit', async () => {
    vi.mocked(api.downloadDocument)
      .mockRejectedValueOnce(apiError(403, 'PFE_NOT_IN_SCOPE', 'Cette pièce ne vous concerne pas.'))
      .mockResolvedValue(undefined);
    render(<StudentProjectPage />);
    const button = await screen.findByRole('button', {
      name: 'Télécharger PFE-2027-014_memoire_v1.pdf',
    });
    fireEvent.click(button);
    const refused = await findAlert('error', 'Cette pièce ne vous concerne pas.');
    // Téléchargement refusé : focus sur le message (N-2).
    await waitFor(() => expect(document.activeElement).toBe(refused));

    fireEvent.click(button);
    await waitFor(() => expect(api.downloadDocument).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(document.querySelector('[data-tone="error"]')).toBeNull());
  });

  it('efface le message d’un dépôt réussi quand un nouveau dépôt échoue', async () => {
    render(<StudentProjectPage />);
    await screen.findByRole('table', { name: 'Pièces du dossier' });
    choosePdf(/^Rapport de plagiat/);
    fireEvent.click(screen.getByRole('button', { name: 'Déposer le rapport de plagiat' }));
    await findAlert('success', 'Le rapport de plagiat est enregistré');

    vi.mocked(api.uploadProjectDocument).mockRejectedValue(
      apiError(409, 'RESOURCE_CONFLICT', 'Remplacement interdit par la campagne.'),
    );
    choosePdf(/^Mémoire final/);
    fireEvent.click(screen.getByRole('button', { name: 'Remplacer le mémoire' }));
    await findAlert('error', 'Remplacement interdit par la campagne.');
    expect(document.querySelector('[data-tone="success"]')).toBeNull();
  });
});
