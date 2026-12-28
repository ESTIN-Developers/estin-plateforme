import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import { navigateTo } from '../../navigation';
import {
  apiError,
  campaign,
  findAlert,
  subject,
  subjectSummary,
  validationError,
} from '../../testing/fixtures';
import { TeacherNewSubjectPage } from './new-subject-page';

vi.mock('../../api');
vi.mock('../../navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../navigation')>()),
  navigateTo: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(navigateTo).mockReset();
  vi.mocked(api.getCurrentCampaign).mockResolvedValue(campaign());
  vi.mocked(api.listMySubjects).mockResolvedValue({
    data: [subjectSummary(), subjectSummary({ ref: 'PFE-2027-015', status: 'rejected' })],
  });
  vi.mocked(api.listCatalogDomains).mockResolvedValue({ data: ['Sécurité', 'Industrie 4.0'] });
  vi.mocked(api.createSubject).mockResolvedValue(subject({ ref: 'PFE-2027-016', status: 'draft' }));
});

const type = (label: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const addResult = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Ajouter un résultat' }));

function fillDraft() {
  type(/^Titre/, '  Vision industrielle  ');
  type(/^Domaine/, 'Sécurité');
  type('Résultat attendu 1', 'Prototype');
  addResult();
  type('Résultat attendu 2', ' Rapport d’évaluation ');
  addResult();
  type(/^Technologies et outils/, 'Python, OpenCV,');
  type(/^Nombre d'étudiants/, '2');
}

describe('proposition d’un sujet', () => {
  it('affiche le titre, le rang du sujet et les champs du formulaire', async () => {
    render(<TeacherNewSubjectPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Proposer un sujet');
    await screen.findByText(/^Sujet 2 sur 4\./);
    for (const label of [
      /^Titre/,
      /^Domaine/,
      /^Description/,
      /^Problématique/,
      'Résultat attendu 1',
      /^Technologies et outils/,
      /^Compétences souhaitées/,
      /^Conditions particulières/,
      /^Nombre d'étudiants/,
    ]) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    expect(screen.getByRole('link', { name: 'Annuler' }).getAttribute('href')).toBe(
      '/pfe/enseignant/sujets',
    );
  });

  it('saisit les textes longs dans des zones de plusieurs lignes ; la problématique compte ses caractères', () => {
    render(<TeacherNewSubjectPage />);
    // Champs que l'API admet sur plusieurs lignes (LOG-2) ; les autres tiennent sur une ligne.
    for (const label of [
      /^Description/,
      /^Problématique/,
      /^Compétences souhaitées/,
      /^Conditions particulières/,
    ]) {
      expect(screen.getByLabelText(label).tagName).toBe('TEXTAREA');
    }
    for (const label of [/^Titre/, /^Domaine/, 'Résultat attendu 1', /^Technologies et outils/]) {
      expect(screen.getByLabelText(label).tagName).toBe('INPUT');
    }
    type(/^Problématique/, 'Détecter les intrusions.');
    const field = screen.getByLabelText(/^Problématique/).closest('.ds-field');
    expect(field?.querySelector('[id$="-compte"]')?.textContent).toBe(
      '24 caractères sur 2\u202f000 au plus, 200 au moins',
    );
  });

  it('après un envoi refusé : récapitulatif des erreurs en tête et focus sur le premier champ en erreur', async () => {
    vi.mocked(api.createSubject).mockRejectedValue(
      validationError([
        { path: 'domain', message: 'Saisissez le domaine.' },
        { path: 'skills', message: 'Saisissez les compétences souhaitées.' },
      ]),
    );
    render(<TeacherNewSubjectPage />);
    type(/^Titre/, 'Vision industrielle');
    fireEvent.click(screen.getByRole('button', { name: 'Soumettre à la scolarité' }));

    const summary = await findAlert('error', 'Corrigez les champs signalés');
    expect(summary.textContent).toContain("Le sujet n'a pas été enregistré");
    expect([...summary.querySelectorAll('li')].map((item) => item.textContent)).toEqual([
      'Domaine\u00a0: Saisissez le domaine.',
      'Compétences souhaitées\u00a0: Saisissez les compétences souhaitées.',
    ]);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/^Domaine/)));
  });

  it('enregistre un brouillon puis revient à la liste', async () => {
    render(<TeacherNewSubjectPage />);
    fillDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' }));

    await waitFor(() =>
      expect(navigateTo).toHaveBeenCalledWith('/pfe/enseignant/sujets?brouillon=PFE-2027-016'),
    );
    expect(api.createSubject).toHaveBeenCalledWith({
      title: 'Vision industrielle',
      domain: 'Sécurité',
      description: null,
      problemStatement: null,
      expectedResults: ['Prototype', 'Rapport d’évaluation'],
      technologies: ['Python', 'OpenCV'],
      skills: null,
      conditions: null,
      capacity: 2,
      submit: false,
    });
  });

  it('soumet le sujet à la scolarité', async () => {
    vi.mocked(api.createSubject).mockResolvedValue(
      subject({ ref: 'PFE-2027-016', status: 'submitted' }),
    );
    render(<TeacherNewSubjectPage />);
    fillDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Soumettre à la scolarité' }));

    await waitFor(() =>
      expect(navigateTo).toHaveBeenCalledWith('/pfe/enseignant/sujets?soumis=PFE-2027-016'),
    );
    expect(vi.mocked(api.createSubject).mock.calls[0]?.[0]).toMatchObject({ submit: true });
  });

  it('ajoute et retire des résultats attendus, une ligne par résultat', async () => {
    render(<TeacherNewSubjectPage />);
    type('Résultat attendu 1', 'Prototype');
    addResult();
    type('Résultat attendu 2', 'Mesure ; puis comparaison');
    addResult();
    type('Résultat attendu 3', 'Rapport');
    fireEvent.click(screen.getByRole('button', { name: 'Retirer le résultat attendu 2' }));

    expect(screen.queryByLabelText('Résultat attendu 3')).toBeNull();
    expect((screen.getByLabelText('Résultat attendu 1') as HTMLInputElement).value).toBe(
      'Prototype',
    );
    expect((screen.getByLabelText('Résultat attendu 2') as HTMLInputElement).value).toBe('Rapport');
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' }));
    await waitFor(() => expect(navigateTo).toHaveBeenCalled());
    expect(vi.mocked(api.createSubject).mock.calls[0]?.[0].expectedResults).toEqual([
      'Prototype',
      'Rapport',
    ]);
  });

  it('limite les résultats attendus à dix', async () => {
    render(<TeacherNewSubjectPage />);
    for (let line = 1; line < 10; line += 1) addResult();
    expect(screen.getByLabelText('Résultat attendu 10')).toBeTruthy();
    const add = screen.getByRole('button', { name: 'Ajouter un résultat' }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    expect(screen.getByLabelText('Résultat attendu 10').getAttribute('maxLength')).toBe('300');
  });

  it('affiche sous le premier résultat l’erreur VALIDATION_FAILED de la liste', async () => {
    vi.mocked(api.createSubject).mockRejectedValue(
      validationError([
        { path: 'expectedResults', message: 'Saisissez au moins un résultat attendu.' },
      ]),
    );
    render(<TeacherNewSubjectPage />);
    type(/^Titre/, 'Vision industrielle');
    fireEvent.click(screen.getByRole('button', { name: 'Soumettre à la scolarité' }));
    await screen.findByText('Saisissez au moins un résultat attendu.');
    expect(screen.getByLabelText('Résultat attendu 1').getAttribute('aria-invalid')).toBe('true');
    // Récapitulatif en tête du formulaire (pas d'autre message que ceux des champs).
    const summary = await findAlert('error', 'Corrigez les champs signalés');
    expect(summary.querySelector('li')?.textContent).toBe(
      'Résultats attendus\u00a0: Saisissez au moins un résultat attendu.',
    );
  });

  it('affiche sous les champs les erreurs VALIDATION_FAILED', async () => {
    vi.mocked(api.createSubject).mockRejectedValue(
      validationError([
        {
          path: 'problemStatement',
          message: 'La problématique doit faire au moins 200 caractères.',
        },
        { path: 'capacity', message: '2 étudiants au maximum selon le règlement.' },
      ]),
    );
    render(<TeacherNewSubjectPage />);
    fillDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Soumettre à la scolarité' }));

    await screen.findByText('La problématique doit faire au moins 200 caractères.');
    expect(screen.getByLabelText(/^Problématique/).getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText(/^Nombre d'étudiants/).getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('2 étudiants au maximum selon le règlement.')).toBeTruthy();
    const summary = await findAlert('error', 'Corrigez les champs signalés');
    expect([...summary.querySelectorAll('li')].map((item) => item.textContent)).toEqual([
      'Problématique\u00a0: La problématique doit faire au moins 200 caractères.',
      "Nombre d'étudiants\u00a0: 2 étudiants au maximum selon le règlement.",
    ]);
    expect(navigateTo).not.toHaveBeenCalled();
  });

  it('affiche dans une alerte une autre erreur de l’API', async () => {
    vi.mocked(api.createSubject).mockRejectedValue(
      apiError(
        422,
        'PFE_SUBJECT_LIMIT_REACHED',
        'Vous avez déjà proposé 4 sujets, le maximum pour cette campagne.',
      ),
    );
    render(<TeacherNewSubjectPage />);
    fillDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' }));
    await findAlert('error', 'Vous avez déjà proposé 4 sujets, le maximum pour cette campagne.');
    expect(navigateTo).not.toHaveBeenCalled();
  });

  it('propositions closes : l’avis remplace le formulaire, rien ne peut être soumis', async () => {
    vi.mocked(api.getCurrentCampaign).mockResolvedValue(campaign({ currentPhase: 'review' }));
    render(<TeacherNewSubjectPage />);
    const notice = await findAlert('warning', 'Les propositions de sujets sont closes');
    expect(notice.textContent).toContain('depuis le 30/11/2026');
    expect(
      within(notice).getByRole('link', { name: 'Revenir à mes sujets' }).getAttribute('href'),
    ).toBe('/pfe/enseignant/sujets');
    expect(screen.queryByRole('form', { name: 'Nouveau sujet' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Soumettre à la scolarité' })).toBeNull();
  });

  it('reste utilisable si la campagne et les sujets sont indisponibles', async () => {
    vi.mocked(api.getCurrentCampaign).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Indisponible.'),
    );
    vi.mocked(api.listMySubjects).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Indisponible.'),
    );
    vi.mocked(api.listCatalogDomains).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Indisponible.'),
    );
    render(<TeacherNewSubjectPage />);
    fillDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' }));
    await waitFor(() => expect(navigateTo).toHaveBeenCalled());
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
  });
});
