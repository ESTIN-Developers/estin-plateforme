import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import {
  activityEntry,
  apiError,
  findAlert,
  pageOf,
  staff,
  subject,
  subjectSummary,
  validationError,
} from '../../testing/fixtures';
import { AdminSubjectPage } from './subject-page';

vi.mock('../../api');

const REF = 'PFE-2027-014';
const submitted = subject({ status: 'submitted' });

const checks: api.Check[] = [
  { code: 'SUPERVISOR_DOMAIN', ok: true, message: "Domaine couvert par l'encadrant." },
  { code: 'TEACHER_QUOTA', ok: true, message: "L'encadrant propose 2 sujets sur 4 possibles." },
  {
    code: 'SIMILAR_TITLES',
    ok: false,
    message: 'Sujet proche : PFE-2027-003 « Détection d’intrusions »',
  },
];

beforeEach(() => {
  vi.mocked(api.getSubject).mockResolvedValue(submitted);
  vi.mocked(api.listSubjectChecks).mockResolvedValue({ data: checks });
  vi.mocked(api.listSubjectHistory).mockResolvedValue({
    data: [
      activityEntry({ id: 3, action: 'Sujet pris en charge', person: staff }),
      activityEntry({ id: 2, action: 'Rappel envoyé', person: null }),
    ],
  });
  vi.mocked(api.listSubjectsForReview).mockResolvedValue(
    pageOf([subjectSummary({ status: 'submitted' }), subjectSummary({ ref: 'PFE-2027-020' })]),
  );
  vi.mocked(api.validateSubject).mockResolvedValue(subject({ status: 'validated' }));
  vi.mocked(api.requestSubjectChanges).mockResolvedValue(subject({ status: 'changes-requested' }));
  vi.mocked(api.rejectSubject).mockResolvedValue(subject({ status: 'rejected' }));
  vi.mocked(api.startSubjectReview).mockResolvedValue(subject({ status: 'in-review' }));
});

const renderPage = () => render(<AdminSubjectPage params={{ ref: REF }} />);

describe('examen d’un sujet (scolarité)', () => {
  it('affiche le sujet, les contrôles automatiques et l’historique', async () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(`Sujet ${REF}`);
    await screen.findByRole('heading', {
      level: 1,
      name: 'Détection d’anomalies dans les réseaux industriels',
    });
    expect(screen.getByText(/Proposé par Samia Belkacem/)).toBeTruthy();
    const sheet = screen.getByRole('table', { name: 'Fiche du sujet' });
    expect(sheet.textContent).toContain('Comment détecter tôt une intrusion');

    const controls = screen.getByRole('table', { name: 'Contrôles automatiques' });
    const [domain, , similar] = within(controls).getAllByRole('row').slice(1);
    expect(domain?.textContent).toContain("Domaine de l'encadrant");
    expect(domain?.textContent).toContain('Conforme');
    expect(similar?.textContent).toContain('À vérifier');
    expect(similar?.textContent).toContain('PFE-2027-003');

    const history = screen.getByRole('table', { name: 'Historique du sujet' });
    // Colonne « Par » : personnel administratif, son identifiant ; opération automatique, « — ».
    const authors = within(history)
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('cell')[2]?.textContent);
    expect(authors).toEqual(['Scolarité (adm-0001)', '—']);
    expect(api.listSubjectChecks).toHaveBeenCalledWith(REF);
  });

  it('affiche l’erreur de l’API dans une alerte', async () => {
    vi.mocked(api.getSubject).mockRejectedValue(
      apiError(404, 'RESOURCE_NOT_FOUND', "Ce sujet n'existe pas."),
    );
    renderPage();
    await findAlert('error', "Ce sujet n'existe pas.");
  });

  it('garde la fiche si les contrôles sont indisponibles', async () => {
    vi.mocked(api.listSubjectChecks).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Contrôles momentanément indisponibles.'),
    );
    renderPage();
    const alert = await findAlert('error', 'Contrôles momentanément indisponibles.');
    expect(alert.textContent).toContain('Contrôles indisponibles');
    expect(screen.getByRole('table', { name: 'Fiche du sujet' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Valider et publier' })).toBeTruthy();
  });

  it('valide et publie le sujet', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Valider et publier' }));
    const done = await findAlert('success', `Le sujet ${REF} est validé et publié`);
    expect(api.validateSubject).toHaveBeenCalledWith(REF);
    await waitFor(() => expect(api.getSubject).toHaveBeenCalledTimes(2));
    // Focus sur la confirmation (N-2).
    await waitFor(() => expect(document.activeElement).toBe(done));
  });

  it('montre le refus de la validation, puis l’efface à la tentative suivante', async () => {
    vi.mocked(api.validateSubject).mockRejectedValueOnce(
      apiError(409, 'PFE_SUBJECT_NOT_EDITABLE', "Le sujet n'est plus en attente de décision."),
    );
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Valider et publier' }));
    const refused = await findAlert('error', "Le sujet n'est plus en attente de décision.");
    // Focus sur le message de l'API (N-2).
    await waitFor(() => expect(document.activeElement).toBe(refused));
    fireEvent.click(screen.getByRole('button', { name: 'Valider et publier' }));
    await findAlert('success', `Le sujet ${REF} est validé et publié`);
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
  });

  it('demande des modifications avec une remarque et une date limite', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Demander des modifications' }));
    const due = screen.getByLabelText(/^À resoumettre avant le/) as HTMLInputElement;
    // Date proposée : dans une semaine.
    expect(due.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(screen.getByLabelText(/^Ce que l'enseignant doit modifier/).tagName).toBe('TEXTAREA');
    fireEvent.change(screen.getByLabelText(/^Ce que l'enseignant doit modifier/), {
      target: { value: '  Précisez les livrables attendus.  ' },
    });
    fireEvent.change(due, { target: { value: '2027-01-20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer la demande' }));

    const sent = await findAlert(
      'success',
      "La demande de modifications est envoyée à l'enseignant",
    );
    await waitFor(() => expect(document.activeElement).toBe(sent));
    expect(api.requestSubjectChanges).toHaveBeenCalledWith(REF, {
      remark: 'Précisez les livrables attendus.',
      dueDate: '2027-01-20',
    });
  });

  it('place les erreurs de la demande sous la remarque et la date (VALIDATION_FAILED)', async () => {
    vi.mocked(api.requestSubjectChanges).mockRejectedValue(
      validationError([
        { path: 'remark', message: 'La remarque fait au moins 10 caractères.' },
        { path: 'dueDate', message: 'La date limite ne peut pas être passée.' },
      ]),
    );
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Demander des modifications' }));
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer la demande' }));

    await screen.findByText('La date limite ne peut pas être passée.');
    expect(screen.getByLabelText(/^À resoumettre avant le/).getAttribute('aria-invalid')).toBe(
      'true',
    );
    expect(screen.getByText('La remarque fait au moins 10 caractères.')).toBeTruthy();
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
    // Focus sur le premier champ invalide : la remarque, avant la date (N-2).
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByLabelText(/^Ce que l'enseignant doit modifier/),
      ),
    );
  });

  it('refuse le sujet avec un motif', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Refuser le sujet' }));
    // Le formulaire remplace les boutons de décision.
    expect(screen.queryByRole('button', { name: 'Valider et publier' })).toBeNull();
    expect(screen.getByLabelText(/^Motif du refus/).tagName).toBe('TEXTAREA');
    fireEvent.change(screen.getByLabelText(/^Motif du refus/), {
      target: { value: 'Sujet hors du périmètre de la formation.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Refuser le sujet' }));
    const rejected = await findAlert('success', `Le sujet ${REF} est refusé`);
    await waitFor(() => expect(document.activeElement).toBe(rejected));
    expect(api.rejectSubject).toHaveBeenCalledWith(REF, {
      reason: 'Sujet hors du périmètre de la formation.',
    });
  });

  it('place l’erreur du motif sous son champ (VALIDATION_FAILED)', async () => {
    vi.mocked(api.rejectSubject).mockRejectedValue(
      validationError([{ path: 'reason', message: 'Le motif fait au moins 10 caractères.' }]),
    );
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Refuser le sujet' }));
    fireEvent.click(screen.getByRole('button', { name: 'Refuser le sujet' }));
    await screen.findByText('Le motif fait au moins 10 caractères.');
    expect(screen.getByLabelText(/^Motif du refus/).getAttribute('aria-invalid')).toBe('true');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText(/^Motif du refus/)),
    );
  });

  it('revient aux boutons de décision quand on annule un formulaire', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Refuser le sujet' }));
    fireEvent.change(screen.getByLabelText(/^Motif du refus/), { target: { value: 'Brouillon' } });
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    fireEvent.click(screen.getByRole('button', { name: 'Refuser le sujet' }));
    expect((screen.getByLabelText(/^Motif du refus/) as HTMLInputElement).value).toBe('');
  });

  it('« Demander des modifications » : focus sur le titre du formulaire, puis rendu au bouton (N3-2)', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Demander des modifications' }));
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 3, name: 'Demander des modifications' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Demander des modifications' }),
    );
  });

  it('« Refuser le sujet » : focus sur le titre du formulaire, puis rendu au bouton (N3-2)', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Refuser le sujet' }));
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 3, name: 'Refuser le sujet' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Refuser le sujet' }));
  });

  it('prend en charge un sujet soumis', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Marquer comme en vérification' }));
    const started = await findAlert('success', `Le sujet ${REF} est en vérification`);
    await waitFor(() => expect(document.activeElement).toBe(started));
    expect(api.startSubjectReview).toHaveBeenCalledWith(REF);
  });

  it('montre un sujet validé sans boutons de décision, avec le sujet suivant à vérifier', async () => {
    vi.mocked(api.getSubject).mockResolvedValue(subject({ status: 'validated' }));
    renderPage();
    await findAlert('success', `Le sujet ${REF} est publié`);
    expect(screen.queryByRole('button', { name: 'Valider et publier' })).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Sujet suivant à vérifier' }).getAttribute('href'),
    ).toBe('/pfe/administration/sujets/PFE-2027-020');
  });

  it('rappelle la demande de modifications et le motif d’un refus', async () => {
    vi.mocked(api.getSubject).mockResolvedValue(
      subject({
        status: 'changes-requested',
        changeRequest: {
          remark: 'Précisez les livrables, comme pour PFE-2026-004.',
          dueDate: '2027-01-20',
        },
      }),
    );
    const { unmount } = renderPage();
    const alert = await findAlert('warning', 'Précisez les livrables, comme pour PFE-2026-004.');
    expect(alert.textContent).toContain('20/01/2027');
    // La cote de la remarque ne se coupe pas (M-1).
    expect([...alert.querySelectorAll('.nobr')].map((element) => element.textContent)).toEqual([
      'PFE-2026-004',
    ]);
    unmount();

    vi.mocked(api.getSubject).mockResolvedValue(
      subject({ status: 'rejected', rejectionReason: 'Hors du périmètre.' }),
    );
    renderPage();
    await findAlert('warning', 'Hors du périmètre.');
  });
});
