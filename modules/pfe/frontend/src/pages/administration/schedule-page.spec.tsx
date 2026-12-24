import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import { navigateTo } from '../../navigation';
import {
  apiError,
  apiErrorWithDetail,
  defense,
  defenseDay,
  findAlert,
  president,
  project,
  roomAvailability,
  teacher,
  validationError,
} from '../../testing/fixtures';
import { AdminSchedulePage } from './schedule-page';

vi.mock('../../api');
vi.mock('../../navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../navigation')>()),
  navigateTo: vi.fn(),
}));

const examiner: api.Person = { id: 'ens-0010', firstName: 'Karim', lastName: 'Benali' };
const otherDefense = defense({
  ref: 'S-0400',
  student: { id: 'etu-0050', firstName: 'Amel', lastName: 'Saidi' },
  start: '2027-06-15T08:00:00Z',
  end: '2027-06-15T09:00:00Z',
});

const availability: api.DefenseAvailability = {
  slots: [
    { start: '09:00', end: '10:00', free: true },
    { start: '09:30', end: '10:30', free: false },
  ],
  rooms: [
    roomAvailability(),
    roomAvailability({ roomId: 'sal-c102', label: 'Salle C102', capacity: 30, equipment: null }),
  ],
  // L'encadrant (ens-0007) figure parmi les jurés autorisés : il n'est pas proposé.
  jurors: [president, teacher, examiner],
  planning: { date: '2027-06-15', defenses: [otherDefense] },
};

const completeProject = project({
  complete: true,
  missingDocuments: [],
  defense: null,
});

const allOk: api.Check[] = [
  { code: 'PROJECT', ok: true, message: 'Les 3 pièces du dossier sont déposées.' },
  { code: 'TIME_SLOT', ok: true, message: 'Créneau 09:00 – 10:00 dans la plage 08:30 – 12:00.' },
  { code: 'ROOM', ok: true, message: 'Salle C101 libre de 09:00 à 10:00.' },
  { code: 'JURY', ok: true, message: 'Jury de 3 enseignants avec un président.' },
  { code: 'JURY_MEMBERS', ok: true, message: 'Les 3 membres du jury sont libres sur ce créneau.' },
  { code: 'STUDENT', ok: true, message: "L'étudiant n'a pas d'autre soutenance." },
];

const ROOM_TAKEN = 'Salle C101 est occupée de 09:00 à 10:00 par la soutenance S-0400.';

beforeEach(() => {
  vi.mocked(api.getProject).mockResolvedValue(completeProject);
  vi.mocked(api.listDefenseSlots).mockResolvedValue({ data: [defenseDay()] });
  vi.mocked(api.getDefenseAvailability).mockResolvedValue(availability);
  vi.mocked(api.verifyDefenseSchedule).mockResolvedValue({
    ok: true,
    checks: allOk,
    start: '2027-06-15T08:00:00Z',
    end: '2027-06-15T09:00:00Z',
  });
  vi.mocked(api.scheduleDefense).mockResolvedValue(defense({ ref: 'S-0413' }));
  vi.mocked(api.rescheduleDefense).mockResolvedValue(defense());
  vi.mocked(api.sendProjectReminder).mockResolvedValue({ recipients: ['etu-0042'] });
  vi.mocked(navigateTo).mockReset();
});

const renderPage = (id = '7') => render(<AdminSchedulePage params={{ id }} />);

/** Remplit le formulaire : créneau de 09:00, salle C101, président et examinateur. */
async function fillForm() {
  fireEvent.click(await screen.findByLabelText('09:00 – 10:00'));
  fireEvent.click(screen.getByLabelText(/^Salle C101/));
  fireEvent.change(screen.getByLabelText(/^Président du jury/), {
    target: { value: 'ens-0002' },
  });
  fireEvent.change(screen.getByLabelText(/^Examinateur/), { target: { value: ' ens-0010 ' } });
}

const request = {
  projectId: 7,
  date: '2027-06-15',
  start: '09:00',
  roomId: 'sal-c101',
  presidentId: 'ens-0002',
  examinerId: 'ens-0010',
};

describe('programmation d’une soutenance (scolarité)', () => {
  it('affiche le dossier, les disponibilités du jour et le planning', async () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Programmer une soutenance');
    await screen.findByRole('heading', {
      level: 1,
      name: 'Programmer la soutenance de Yacine Haddad',
    });
    expect(api.getProject).toHaveBeenCalledWith(7);
    // Les observations admettent plusieurs lignes (API) ; les identifiants du jury, une seule.
    expect(screen.getByLabelText(/^Observations/).tagName).toBe('TEXTAREA');
    expect(screen.getByLabelText(/^Président du jury/).tagName).toBe('INPUT');
    // Sans jour choisi : le jour proposé par l'API. Les disponibilités se chargent après le dossier
    // (effet du formulaire) : l'appel est attendu, pas supposé.
    await waitFor(() => expect(api.getDefenseAvailability).toHaveBeenCalledWith({}));
    await waitFor(() =>
      expect((screen.getByLabelText(/^Jour/) as HTMLInputElement).value).toBe('2027-06-15'),
    );
    expect(screen.getByLabelText('09:30 – 10:30 (aucune salle libre)')).toBeTruthy();
    expect(screen.getByLabelText('Salle C101 · 40 places · Vidéoprojecteur')).toBeTruthy();
    expect(screen.getByText(/Samia Belkacem/, { selector: 'p' }).textContent).toContain(
      'troisième membre du jury',
    );
    const options = [...document.querySelectorAll('datalist option')].map((option) =>
      option.getAttribute('value'),
    );
    expect(options).toEqual(['ens-0002', 'ens-0010']);
    const planning = screen.getByRole('table', { name: 'Planning du 15/06/2027' });
    expect(within(planning).getAllByRole('row')[1]?.textContent).toContain('Amel Saidi');
  });

  it('affiche l’erreur de l’API dans une alerte', async () => {
    vi.mocked(api.getProject).mockRejectedValue(
      apiError(404, 'RESOURCE_NOT_FOUND', "Ce dossier n'existe pas."),
    );
    renderPage();
    await findAlert('error', "Ce dossier n'existe pas.");
  });

  it('change de jour et recharge les disponibilités', async () => {
    renderPage();
    const day = await screen.findByLabelText(/^Jour/);
    fireEvent.change(day, { target: { value: '2027-06-16' } });
    await waitFor(() =>
      expect(api.getDefenseAvailability).toHaveBeenLastCalledWith({ date: '2027-06-16' }),
    );
  });

  it('place l’erreur du jour sous son champ (VALIDATION_FAILED sur query.date)', async () => {
    vi.mocked(api.getDefenseAvailability).mockRejectedValue(
      validationError([{ path: 'query.date', message: 'Date attendue au format AAAA-MM-JJ.' }]),
    );
    renderPage();
    await screen.findByText('Date attendue au format AAAA-MM-JJ.');
    expect(screen.getByLabelText(/^Jour/).getAttribute('aria-invalid')).toBe('true');
  });

  it('vérifie la programmation sans rien enregistrer', async () => {
    renderPage();
    await fillForm();
    fireEvent.click(screen.getByRole('button', { name: 'Vérifier les disponibilités' }));
    const verified = await findAlert('success', 'Aucun conflit');
    // Focus sur le résultat de la vérification (N-2).
    await waitFor(() => expect(document.activeElement).toBe(verified));
    expect(api.verifyDefenseSchedule).toHaveBeenCalledWith(request, {});
    expect(api.scheduleDefense).not.toHaveBeenCalled();
    const checks = screen.getByRole('table', { name: 'Vérifications de la programmation' });
    expect(within(checks).getAllByRole('row')).toHaveLength(7);
  });

  it('montre les vérifications en échec sous leurs champs et dans le planning', async () => {
    vi.mocked(api.verifyDefenseSchedule).mockResolvedValue({
      ok: false,
      checks: allOk.map((check) =>
        check.code === 'ROOM'
          ? {
              code: 'ROOM',
              ok: false,
              message: ROOM_TAKEN,
              detail: { field: 'roomId', defenseRef: 'S-0400' },
            }
          : check,
      ),
    });
    renderPage();
    await fillForm();
    fireEvent.click(screen.getByRole('button', { name: 'Vérifier les disponibilités' }));
    const alert = await findAlert('warning', '1 point à régler');
    expect(alert.textContent).toContain(ROOM_TAKEN);
    // Focus sur le résultat de la vérification, même en échec (N-2).
    await waitFor(() => expect(document.activeElement).toBe(alert));
    const checks = screen.getByRole('table', { name: 'Vérifications de la programmation' });
    // Cellule par son nom : la cote S-0400 du message est dans un `Ref` (M-1).
    const roomCell = within(checks).getByRole('cell', { name: ROOM_TAKEN });
    expect(roomCell.closest('tr')?.textContent).toContain('À régler');
    // Message sous le groupe des salles (dernière option).
    expect(screen.getByLabelText(/^Salle C102/).getAttribute('aria-invalid')).toBe('true');
    const planning = screen.getByRole('table', { name: 'Planning du 15/06/2027' });
    expect(within(planning).getAllByRole('row')[1]?.textContent).toContain('En conflit');
    // La cote du message de l'API ne se coupe pas : avis, tableau et champ (M-1).
    const unbroken = (element: Element | null | undefined) =>
      [...(element?.querySelectorAll('.nobr') ?? [])].map((ref) => ref.textContent);
    expect(unbroken(alert)).toEqual(['S-0400']);
    expect(unbroken(roomCell)).toEqual(['S-0400']);
  });

  it('programme la soutenance et ouvre sa page', async () => {
    renderPage();
    await fillForm();
    fireEvent.change(screen.getByLabelText(/^Observations/), {
      target: { value: ' Prévoir un vidéoprojecteur. ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer la soutenance' }));
    await waitFor(() =>
      expect(navigateTo).toHaveBeenCalledWith(
        '/pfe/administration/soutenances/S-0413?programmee=1',
      ),
    );
    expect(api.scheduleDefense).toHaveBeenCalledWith({
      ...request,
      remarks: 'Prévoir un vidéoprojecteur.',
    });
  });

  it('montre un conflit de programmation (PFE_SCHEDULE_CONFLICT) et ses vérifications', async () => {
    const busy = 'ens-0002 (président) siège déjà au jury de la soutenance S-0400 sur ce créneau.';
    vi.mocked(api.scheduleDefense).mockRejectedValue(
      apiErrorWithDetail(
        409,
        'PFE_SCHEDULE_CONFLICT',
        '1 point à régler avant de confirmer la soutenance.',
        {
          checks: allOk.map((check) =>
            check.code === 'JURY_MEMBERS'
              ? {
                  code: 'JURY_MEMBERS',
                  ok: false,
                  message: busy,
                  detail: { field: 'presidentId', teacherId: 'ens-0002', defenseRef: 'S-0400' },
                }
              : check,
          ),
          fields: [{ path: 'presidentId', rule: 'JURY_MEMBERS', message: busy }],
        },
      ),
    );
    renderPage();
    await fillForm();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer la soutenance' }));

    const alert = await findAlert('error', '1 point à régler avant de confirmer la soutenance.');
    expect(alert.textContent).toContain(busy);
    const checks = screen.getByRole('table', { name: 'Vérifications de la programmation' });
    expect(within(checks).getByRole('cell', { name: busy }).closest('tr')?.textContent).toContain(
      'À régler',
    );
    expect(screen.getByLabelText(/^Président du jury/).getAttribute('aria-invalid')).toBe('true');
    // Refus : focus sur le premier champ en cause (N-2).
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText(/^Président du jury/)),
    );
    expect(navigateTo).not.toHaveBeenCalled();
  });

  it('place les erreurs de la programmation sous leurs champs (VALIDATION_FAILED)', async () => {
    vi.mocked(api.scheduleDefense).mockRejectedValue(
      validationError([
        { path: 'start', message: 'Aucune plage de soutenances ne couvre ce créneau.' },
        { path: 'examinerId', message: 'Identifiant attendu : ens-NNNN.' },
      ]),
    );
    renderPage();
    await fillForm();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer la soutenance' }));
    await screen.findByText('Identifiant attendu : ens-NNNN.');
    expect(screen.getByLabelText(/^Examinateur/).getAttribute('aria-invalid')).toBe('true');
    expect(
      screen.getByLabelText('09:30 – 10:30 (aucune salle libre)').getAttribute('aria-invalid'),
    ).toBe('true');
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
    // Focus sur le premier champ invalide du formulaire : le créneau, avant le jury (N-2).
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByLabelText('09:30 – 10:30 (aucune salle libre)'),
      ),
    );
  });

  describe('résultat périmé dès qu’un choix change', () => {
    const PLACEHOLDER = /vérifiez les disponibilités : rien n'est enregistré/;
    const checksTable = () =>
      screen.queryByRole('table', { name: 'Vérifications de la programmation' });

    it('efface « Aucun conflit » et les vérifications quand la salle change', async () => {
      renderPage();
      await fillForm();
      fireEvent.click(screen.getByRole('button', { name: 'Vérifier les disponibilités' }));
      await findAlert('success', 'Aucun conflit');
      expect(checksTable()).not.toBeNull();

      fireEvent.click(screen.getByLabelText(/^Salle C102/));
      expect(document.querySelector('[data-tone="success"]')).toBeNull();
      expect(checksTable()).toBeNull();
      expect(screen.getByText(PLACEHOLDER)).toBeTruthy();
    });

    it('efface une vérification en échec, ses messages et ses conflits quand le jury change', async () => {
      vi.mocked(api.verifyDefenseSchedule).mockResolvedValue({
        ok: false,
        checks: allOk.map((check) =>
          check.code === 'ROOM'
            ? {
                code: 'ROOM',
                ok: false,
                message: ROOM_TAKEN,
                detail: { field: 'roomId', defenseRef: 'S-0400' },
              }
            : check,
        ),
      });
      renderPage();
      await fillForm();
      fireEvent.click(screen.getByRole('button', { name: 'Vérifier les disponibilités' }));
      await findAlert('warning', '1 point à régler');
      expect(screen.getByLabelText(/^Salle C102/).getAttribute('aria-invalid')).toBe('true');

      fireEvent.change(screen.getByLabelText(/^Président du jury/), {
        target: { value: 'ens-0010' },
      });
      expect(document.querySelector('[data-tone="warning"]')).toBeNull();
      expect(checksTable()).toBeNull();
      expect(screen.queryByText(ROOM_TAKEN)).toBeNull();
      expect(screen.getByLabelText(/^Salle C102/).getAttribute('aria-invalid')).toBeNull();
      const planning = screen.getByRole('table', { name: 'Planning du 15/06/2027' });
      expect(within(planning).getAllByRole('row')[1]?.textContent).not.toContain('En conflit');
    });

    it('efface un refus (409) et ses vérifications quand le créneau ou l’examinateur change', async () => {
      const busy =
        'ens-0002 (président) siège déjà au jury de la soutenance S-0400 sur ce créneau.';
      vi.mocked(api.scheduleDefense).mockRejectedValue(
        apiErrorWithDetail(
          409,
          'PFE_SCHEDULE_CONFLICT',
          '1 point à régler avant de confirmer la soutenance.',
          {
            checks: allOk.map((check) =>
              check.code === 'JURY_MEMBERS'
                ? {
                    code: 'JURY_MEMBERS',
                    ok: false,
                    message: busy,
                    detail: { field: 'presidentId', defenseRef: 'S-0400' },
                  }
                : check,
            ),
            fields: [{ path: 'presidentId', rule: 'JURY_MEMBERS', message: busy }],
          },
        ),
      );
      renderPage();
      await fillForm();
      fireEvent.click(screen.getByRole('button', { name: 'Confirmer la soutenance' }));
      await findAlert('error', '1 point à régler avant de confirmer la soutenance.');
      expect(screen.getByLabelText(/^Président du jury/).getAttribute('aria-invalid')).toBe('true');

      fireEvent.change(screen.getByLabelText(/^Examinateur/), { target: { value: 'ens-0099' } });
      expect(document.querySelector('[data-tone="error"]')).toBeNull();
      expect(checksTable()).toBeNull();
      expect(screen.queryByText(busy)).toBeNull();
      expect(screen.getByLabelText(/^Président du jury/).getAttribute('aria-invalid')).toBeNull();

      // Même chose pour un autre créneau après un nouveau refus.
      fireEvent.click(screen.getByRole('button', { name: 'Confirmer la soutenance' }));
      await findAlert('error', '1 point à régler avant de confirmer la soutenance.');
      fireEvent.click(screen.getByLabelText('09:30 – 10:30 (aucune salle libre)'));
      expect(document.querySelector('[data-tone="error"]')).toBeNull();
      expect(checksTable()).toBeNull();
    });
  });

  it('ne propose ni créneaux ni salles vides quand les disponibilités sont indisponibles', async () => {
    vi.mocked(api.getDefenseAvailability).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Disponibilités momentanément indisponibles.'),
    );
    renderPage();
    await findAlert('error', 'Disponibilités momentanément indisponibles.');
    expect(screen.queryByText(/Aucun créneau ce jour-là/)).toBeNull();
    expect(screen.queryByText(/Aucune salle n'est ouverte/)).toBeNull();
  });

  it('refuse un identifiant de dossier invalide sans appeler l’API', async () => {
    renderPage('abc');
    await findAlert('error', "Ce dossier n'existe pas.");
    expect(api.getProject).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Programmer une soutenance');
  });

  describe('déplacement', () => {
    const scheduled = defense({ start: '2099-06-15T08:00:00Z', end: '2099-06-15T09:00:00Z' });

    beforeEach(() => {
      vi.mocked(api.getProject).mockResolvedValue(
        project({
          complete: true,
          missingDocuments: [],
          defenseRef: scheduled.ref,
          defense: scheduled,
        }),
      );
    });

    it('reprend la soutenance programmée et l’enregistre au nouveau créneau', async () => {
      renderPage();
      await screen.findByRole('heading', {
        level: 1,
        name: 'Déplacer la soutenance de Yacine Haddad',
      });
      await waitFor(() =>
        expect(api.getDefenseAvailability).toHaveBeenCalledWith({ date: '2099-06-15' }),
      );
      expect((screen.getByLabelText(/^Président du jury/) as HTMLInputElement).value).toBe(
        'ens-0002',
      );
      expect((screen.getByLabelText(/^Examinateur/) as HTMLInputElement).value).toBe('ens-0099');
      expect((screen.getByLabelText(/^Soutenance déplacée/) as HTMLInputElement).value).toBe(
        'S-0412',
      );
      await waitFor(() =>
        expect((screen.getByLabelText('09:00 – 10:00') as HTMLInputElement).checked).toBe(true),
      );
      expect((screen.getByLabelText(/^Salle C101/) as HTMLInputElement).checked).toBe(true);

      fireEvent.change(screen.getByLabelText(/^Examinateur/), { target: { value: 'ens-0010' } });
      fireEvent.click(screen.getByRole('button', { name: 'Vérifier les disponibilités' }));
      await findAlert('success', 'Aucun conflit');
      expect(api.verifyDefenseSchedule).toHaveBeenCalledWith(
        { ...request, date: '2099-06-15' },
        { excludeRef: 'S-0412' },
      );

      fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le déplacement' }));
      await waitFor(() =>
        expect(navigateTo).toHaveBeenCalledWith(
          '/pfe/administration/soutenances/S-0412?deplacee=1',
        ),
      );
      const { projectId: _projectId, ...input } = request;
      expect(api.rescheduleDefense).toHaveBeenCalledWith('S-0412', {
        ...input,
        date: '2099-06-15',
      });
    });

    it('place l’erreur de query.excludeRef sous la soutenance déplacée', async () => {
      vi.mocked(api.verifyDefenseSchedule).mockRejectedValue(
        validationError([{ path: 'query.excludeRef', message: 'Soutenance d’un autre dossier.' }]),
      );
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Vérifier les disponibilités' }));
      await screen.findByText('Soutenance d’un autre dossier.');
      expect(screen.getByLabelText(/^Soutenance déplacée/).getAttribute('aria-invalid')).toBe(
        'true',
      );
    });

    it('ne déplace plus une soutenance dont le rapport est déposé', async () => {
      vi.mocked(api.getProject).mockResolvedValue(
        project({
          complete: true,
          missingDocuments: [],
          defenseRef: 'S-0412',
          defense: defense({ status: 'report-filed' }),
        }),
      );
      renderPage();
      await findAlert('info', 'La soutenance S-0412 ne peut plus être déplacée');
      expect(screen.queryByRole('button', { name: /Enregistrer|Confirmer/ })).toBeNull();
      expect(
        screen.getByRole('link', { name: 'Voir la soutenance S-0412' }).getAttribute('href'),
      ).toBe('/pfe/administration/soutenances/S-0412');
    });
  });

  it('montre les pièces manquantes d’un dossier incomplet et envoie un rappel', async () => {
    vi.mocked(api.getProject).mockResolvedValue(project());
    renderPage();
    const alert = await findAlert('warning', 'Dossier incomplet');
    expect(alert.textContent).toContain('Manque\u00a0: Mémoire final, Rapport de plagiat');
    expect(screen.queryByRole('button', { name: 'Confirmer la soutenance' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer un rappel' }));
    const sent = await findAlert('success', 'Rappel envoyé à Yacine Haddad (étudiant).');
    // Focus sur la confirmation (N-2).
    await waitFor(() => expect(document.activeElement).toBe(sent));
    expect(api.sendProjectReminder).toHaveBeenCalledWith(7);
  });

  it('rappel refusé : focus sur le message de l’API (N-2)', async () => {
    vi.mocked(api.getProject).mockResolvedValue(project());
    vi.mocked(api.sendProjectReminder).mockRejectedValue(
      apiError(409, 'RESOURCE_CONFLICT', 'Le dossier est complet.'),
    );
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Envoyer un rappel' }));
    const refused = await findAlert('error', 'Le dossier est complet.');
    await waitFor(() => expect(document.activeElement).toBe(refused));
  });
});
