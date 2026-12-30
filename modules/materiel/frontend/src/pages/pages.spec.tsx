import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Refusal, fakeApi, pageOf } from '../testing/fake-api';
import {
  ID,
  OTHER_ID,
  laptop,
  meriem,
  rayan,
  references,
  request,
  sensor,
} from '../testing/fixtures';
import { renderPage } from '../testing/render-page';

const goTo = vi.hoisted(() => vi.fn());
vi.mock('../navigate', () => ({ goTo }));

const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const invalid = (...fields: [string, string][]) =>
  new Refusal(422, {
    code: 'VALIDATION_FAILED',
    message: 'La requête contient des champs invalides.',
    detail: { fields: fields.map(([path, message]) => ({ path, rule: 'REQUIRED', message })) },
  });

beforeEach(() => goTo.mockReset());
afterEach(() => vi.unstubAllGlobals());

describe('matériel (E5 à E7)', () => {
  const lists = {
    'GET /reference-values': references,
    'GET /equipment/filter-options': { suppliers: ['A'], users: [rayan] },
  };

  it('combine les filtres et revient à la première page', async () => {
    const calls = fakeApi('guest', { ...lists, 'GET /equipment': pageOf([laptop], 45) });
    renderPage('equipements');
    await screen.findByRole('table', { name: 'Matériel' });
    click('Suivant');
    await waitFor(() => expect(calls.at(-1)?.query.get('page')).toBe('2'));
    type('Catégorie', 'c1');
    type('État', 'available');
    await waitFor(() => {
      const query = calls.at(-1)?.query;
      expect(query?.get('categoryId')).toBe('c1');
      expect(query?.get('state')).toBe('available');
      expect(query?.get('page')).toBe('1');
    });
    expect(screen.queryByRole('link', { name: 'Ajouter un matériel' })).toBeNull();
  });

  it('propose de réinitialiser quand rien ne correspond', async () => {
    const calls = fakeApi('guest', { ...lists, 'GET /equipment': pageOf([]) });
    renderPage('equipements');
    await screen.findByText('Aucun matériel trouvé');
    type('Désignation ou référence', 'zzz');
    await waitFor(() => expect(calls.at(-1)?.query.get('q')).toBe('zzz'));
    fireEvent.click(
      (await screen.findAllByRole('button', { name: /Réinitialiser/ })).at(-1) as Element,
    );
    await waitFor(() => expect(calls.at(-1)?.query.has('q')).toBe(false));
  });

  it('signale une référence en double sous le champ et garde la saisie', async () => {
    fakeApi('team_lead', {
      'GET /reference-values': references,
      'GET /assignable-members': [rayan],
      'POST /equipment': invalid(['reference', 'Cette référence existe déjà.']),
    });
    renderPage('equipements/nouveau');
    await screen.findByLabelText(/^Désignation/);
    type(/^Désignation/, 'PC portable');
    type(/^Référence/, 'LIT-PC-014');
    click('Enregistrer');
    expect((await screen.findByRole('alert')).textContent).toBe('Cette référence existe déjà.');
    expect((screen.getByLabelText(/^Désignation/) as HTMLInputElement).value).toBe('PC portable');
    expect(goTo).not.toHaveBeenCalled();
  });

  it('modifie une fiche et garde un utilisateur qui n’est plus membre actif', async () => {
    const calls = fakeApi('team_lead', {
      'GET /reference-values': references,
      'GET /assignable-members': [meriem],
      [`GET /equipment/${ID}`]: laptop,
      [`PATCH /equipment/${ID}`]: laptop,
    });
    renderPage(`equipements/${ID}/modifier`);
    const user = (await screen.findByLabelText(/^Utilisateur actuel/)) as HTMLSelectElement;
    await waitFor(() => expect(user.options).toHaveLength(3));
    expect(user.value).toBe('ens-0002');
    type(/^Utilisateur actuel/, '');
    click('Enregistrer');
    await waitFor(() =>
      expect(goTo).toHaveBeenCalledWith(`/materiel/equipements/${ID}`, 'updated'),
    );
    expect(calls.find((call) => call.method === 'PATCH')?.body).toMatchObject({
      currentUserId: '',
    });
  });

  it('ajoute une catégorie sans quitter le formulaire', async () => {
    let values = references;
    fakeApi('team_lead', {
      'GET /reference-values': () => values,
      'GET /assignable-members': [],
      'POST /reference-values': () => {
        const created = { id: 'c2', kind: 'category', label: 'Optique' };
        values = [...values, created];
        return created;
      },
    });
    renderPage('equipements/nouveau');
    fireEvent.click(await screen.findByRole('button', { name: /à cette liste : Catégorie/ }));
    type('Nouvelle valeur', 'Optique');
    fireEvent.keyDown(screen.getByLabelText('Nouvelle valeur'), { key: 'Enter' });
    await waitFor(() =>
      expect((screen.getByLabelText(/^Catégorie/) as HTMLSelectElement).value).toBe('c2'),
    );
  });

  it('montre l’étiquette et l’historique en lecture seule à un responsable', async () => {
    fakeApi('team_lead', {
      [`GET /equipment/${ID}`]: laptop,
      [`GET /equipment/${ID}/label`]: {
        url: `https://litan.example/materiel/equipements/${ID}`,
        reference: laptop.reference,
        designation: laptop.designation,
      },
      [`GET /equipment/${ID}/movements`]: pageOf([
        {
          id: 'm1',
          createdAt: '2026-12-10T10:05:00.000Z',
          type: 'assignment',
          user: rayan,
          from: null,
          to: null,
          author: meriem,
        },
      ]),
      'GET /interventions': pageOf([]),
    });
    renderPage(`equipements/${ID}`);
    const history = await screen.findByRole('table', { name: 'Historique des mouvements' });
    expect(within(history).getByText('10/12/2026 11:05')).toBeTruthy();
    expect(within(history).getByText('Affectation')).toBeTruthy();
    expect(within(history).queryByRole('button')).toBeNull();
    expect(screen.getByRole('img', { name: 'QR code de la fiche LIT-PC-014' })).toBeTruthy();
    expect(screen.getByRole('button', { name: "Imprimer l'étiquette" })).toBeTruthy();
  });

  it('ne montre à un invité que la fiche, et ne demande rien d’autre', async () => {
    const calls = fakeApi('guest', { [`GET /equipment/${ID}`]: laptop });
    renderPage(`equipements/${ID}`);
    await screen.findByText('03/11/2026');
    expect(calls.map((call) => call.path)).toEqual(['/me', `/equipment/${ID}`]);
    expect(screen.queryByText('Signaler une anomalie')).toBeNull();
    expect(screen.queryByText('Modifier')).toBeNull();
  });
});

describe('composants et emprunts (E8, E9)', () => {
  it('limite la liste aux stocks faibles', async () => {
    const calls = fakeApi('associate', {
      'GET /reference-values': references,
      'GET /components': pageOf([sensor]),
    });
    renderPage('composants');
    const table = await screen.findByRole('table', { name: 'Composants électroniques' });
    expect(within(table).getByText('Stock faible')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Stock faible uniquement'));
    await waitFor(() => expect(calls.at(-1)?.query.get('low')).toBe('true'));
  });

  it('prévient d’un stock insuffisant avant l’envoi, et n’appelle pas l’API', async () => {
    const calls = fakeApi('permanent', {
      'GET /components': pageOf([sensor]),
      'GET /loans/mine': pageOf([]),
    });
    renderPage('emprunts');
    await screen.findByRole('option', { name: /Capteur HC-SR04/ });
    type(/^Composant/, ID);
    expect(screen.getByText('Disponible : 3')).toBeTruthy();
    type(/^Quantité/, '5');
    expect(screen.getByRole('alert').textContent).toBe('Stock insuffisant : 3 disponible(s).');
    click("Confirmer l'emprunt");
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('montre le refus de l’API si le stock a baissé entre-temps', async () => {
    fakeApi('permanent', {
      [`GET /components/${ID}`]: sensor,
      'GET /components': pageOf([sensor]),
      'GET /loans/mine': pageOf([]),
      'POST /loans': new Refusal(409, {
        code: 'MATERIEL_INSUFFICIENT_STOCK',
        message: 'Stock insuffisant : 0 unité disponible.',
      }),
    });
    renderPage(`emprunts?composant=${ID}`);
    await screen.findByText('Disponible : 3');
    click("Confirmer l'emprunt");
    expect(await screen.findByText('Stock insuffisant : 0 unité disponible.')).toBeTruthy();
  });

  it('rend une partie d’un emprunt', async () => {
    const loan = {
      id: OTHER_ID,
      component: { id: ID, name: 'Carte Arduino Uno' },
      borrower: rayan,
      quantity: 2,
      remaining: 2,
      borrowedAt: '2026-12-10T09:00:00.000Z',
      closedAt: null,
    };
    const calls = fakeApi('permanent', {
      'GET /components': pageOf([]),
      'GET /loans/mine': pageOf([loan]),
      [`POST /loans/${OTHER_ID}/returns`]: { ...loan, remaining: 1 },
    });
    renderPage('emprunts');
    const table = await screen.findByRole('table', { name: 'Mes emprunts en cours' });
    fireEvent.change(within(table).getByLabelText(/Quantité à rendre/), { target: { value: '1' } });
    fireEvent.click(within(table).getByRole('button', { name: 'Retourner' }));
    await screen.findByText('Le retour est enregistré.');
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({ quantity: 1 });
  });

  it('n’envoie que les champs modifiés d’un composant', async () => {
    const calls = fakeApi('team_lead', {
      'GET /reference-values': references,
      [`GET /components/${ID}`]: sensor,
      [`GET /components/${ID}/stock-movements`]: pageOf([]),
      [`PATCH /components/${ID}`]: sensor,
    });
    renderPage(`composants/${ID}`);
    await screen.findByLabelText(/^Seuil minimal/);
    type(/^Seuil minimal/, '2');
    click('Enregistrer');
    await screen.findByText('Le composant est à jour.');
    expect(calls.find((call) => call.method === 'PATCH')?.body).toEqual({ threshold: 2 });
  });
});

describe('demandes (E11 à E13)', () => {
  it('signale une justification vide et n’enregistre pas', async () => {
    const calls = fakeApi('associate', {
      'POST /requests': invalid(['justification', 'Ce champ est obligatoire.']),
    });
    renderPage('demandes/nouvelle');
    await screen.findByLabelText(/^Type/);
    type(/^Type/, 'restocking');
    type(/^Désignation/, 'Câbles HDMI');
    type(/^Quantité/, '5');
    click('Envoyer la demande');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Ce champ est obligatoire.');
    expect(calls.at(-1)?.body).toEqual({
      type: 'restocking',
      designation: 'Câbles HDMI',
      quantity: 5,
      justification: '',
    });
    expect(goTo).not.toHaveBeenCalled();
  });

  it('montre la date de chaque étape et « à venir » pour les suivantes', async () => {
    fakeApi('permanent', {
      'GET /requests/mine': pageOf([
        {
          ...request,
          status: 'approved',
          events: [
            ...request.events,
            { status: 'approved', at: '2026-12-13T09:00:00.000Z', author: meriem, reason: null },
          ],
        },
      ]),
    });
    renderPage('demandes');
    const steps = within(await screen.findByRole('list', { name: 'Avancement' })).getAllByRole(
      'listitem',
    );
    expect(steps.map((step) => step.textContent)).toEqual([
      'En attente12/12/2026par Rayan Yahiaoui',
      'Validée13/12/2026par Meriem Lounis',
      'En coursà venir',
      'Livréeà venir',
    ]);
  });

  it('exige un motif pour refuser, puis enregistre la décision', async () => {
    let status = 'pending';
    const calls = fakeApi('team_lead', {
      [`GET /requests/${ID}`]: () => ({ ...request, status }),
      [`POST /requests/${ID}/refusal`]: (call: { body: unknown }) => {
        if (!(call.body as { reason: string }).reason)
          return invalid(['reason', 'Indiquez le motif du refus.']);
        status = 'refused';
        return { ...request, status };
      },
    });
    renderPage(`demandes/${ID}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Refuser' }));
    await screen.findByText('Indiquez le motif du refus.');
    type(/^Motif/, 'Déjà en stock.');
    click('Refuser');
    await screen.findByText(/Le statut de la demande est à jour/);
    expect(calls.filter((call) => call.method === 'POST')).toHaveLength(2);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Valider' })).toBeNull());
  });

  it('ne propose aucune décision au demandeur', async () => {
    fakeApi('permanent', { [`GET /requests/${ID}`]: request });
    renderPage(`demandes/${ID}`);
    await screen.findByText('Nécessaire aux essais.');
    expect(screen.queryByRole('button', { name: 'Valider' })).toBeNull();
  });

  it('propose d’ajouter une demande livrée à l’inventaire', async () => {
    const delivered = {
      ...request,
      status: 'delivered',
      type: 'restocking',
      quantity: 20,
      integratedQuantity: 5,
    };
    const calls = fakeApi('team_lead', {
      [`GET /requests/${ID}`]: delivered,
      'GET /components': pageOf([{ ...sensor, id: OTHER_ID }]),
      [`POST /requests/${ID}/integration`]: delivered,
    });
    renderPage(`demandes/${ID}`);
    await screen.findByText('Reste à ajouter : 15 sur 20.');
    await screen.findByRole('option', { name: /Capteur HC-SR04/ });
    type(/^Composant/, OTHER_ID);
    click('Ajouter au stock');
    await screen.findByText("L'ajout est enregistré.");
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
      target: 'existing_component',
      componentId: OTHER_ID,
      quantity: 15,
    });
  });
});

describe('maintenance (E10), journal (E4) et accueil (E2)', () => {
  const anomaly = {
    id: OTHER_ID,
    equipment: {
      id: ID,
      reference: 'LIT-IMP-001',
      designation: 'Imprimante 3D',
      state: 'available',
    },
    description: 'La buse ne chauffe plus.',
    reporter: rayan,
    status: 'reported',
    createdAt: '2026-12-14T08:00:00.000Z',
    handledBy: null,
    handledAt: null,
    resolvedBy: null,
    resolvedAt: null,
    resolution: null,
  };

  it('préremplit l’équipement quand on vient de sa fiche', async () => {
    const calls = fakeApi('associate', {
      [`GET /equipment/${ID}`]: laptop,
      'GET /equipment': pageOf([]),
      'POST /anomalies': anomaly,
    });
    renderPage(`maintenance/signaler?equipement=${ID}`);
    await waitFor(() =>
      expect((screen.getByLabelText(/^Équipement/) as HTMLSelectElement).value).toBe(ID),
    );
    type(/^Description/, 'Écran noir.');
    click('Envoyer le signalement');
    await waitFor(() => expect(goTo).toHaveBeenCalledWith('/materiel/maintenance', 'sent'));
    expect(calls.at(-1)?.body).toEqual({ equipmentId: ID, description: 'Écran noir.' });
  });

  it('prend en charge une anomalie en choisissant l’état', async () => {
    const calls = fakeApi('team_lead', {
      [`GET /anomalies/${OTHER_ID}`]: anomaly,
      'GET /interventions': pageOf([]),
      'GET /assignable-members': [rayan],
      [`POST /anomalies/${OTHER_ID}/handling`]: anomaly,
    });
    renderPage(`maintenance/anomalies/${OTHER_ID}`);
    await screen.findByLabelText("Nouvel état de l'équipement");
    type("Nouvel état de l'équipement", 'under_maintenance');
    click('Prendre en charge');
    await screen.findByText(/L'anomalie est prise en charge/);
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
      state: 'under_maintenance',
    });
  });

  it('marque une échéance comme effectuée et annonce la suivante', async () => {
    const plan = {
      id: ID,
      equipment: anomaly.equipment,
      title: 'Graissage',
      plannedOn: '2027-01-10',
      periodDays: 90,
      reminderDays: 7,
      active: true,
      due: 'soon',
      lastCompletedOn: null,
    };
    const calls = fakeApi('team_lead', {
      'GET /maintenance-plans': pageOf([plan]),
      'GET /equipment': pageOf([]),
      [`POST /maintenance-plans/${ID}/completion`]: { ...plan, plannedOn: '2027-03-27' },
    });
    renderPage('maintenance/preventive');
    const table = await screen.findByRole('table');
    fireEvent.click(within(table).getByRole('button', { name: 'Marquer comme effectuée' }));
    await screen.findByText('Maintenance effectuée. Prochaine échéance : 27/03/2027.');
    expect(calls.find((call) => call.method === 'POST')?.body).toMatchObject({
      plannedOn: '2027-01-10',
    });
  });

  it('filtre le journal et n’offre aucune action dessus', async () => {
    const calls = fakeApi('admin', {
      'GET /journal-entries': pageOf([
        {
          id: 'j1',
          createdAt: '2026-12-10T10:05:00.000Z',
          actor: meriem,
          action: 'equipment.assign',
          object: 'LIT-PC-014',
          outcome: 'success',
          detail: null,
        },
      ]),
    });
    renderPage('journal');
    const table = await screen.findByRole('table', { name: 'Journal des actions' });
    expect(within(table).getByText('Affectation')).toBeTruthy();
    expect(within(table).queryByRole('button')).toBeNull();
    type('Utilisateur', 'ens-0010');
    type('Du', '2026-12-01');
    await waitFor(() => {
      expect(calls.at(-1)?.query.get('actorId')).toBe('ens-0010');
      expect(calls.at(-1)?.query.get('from')).toBe('2026-12-01');
    });
  });

  it('montre les blocs du rôle, la sauvegarde manquante et les avis', async () => {
    const calls = fakeApi('admin', {
      'GET /dashboard': {
        equipment: 23,
        myLoans: 0,
        myRequests: 1,
        lead: {
          lowStock: 1,
          pendingRequests: 1,
          openAnomalies: 2,
          dueMaintenance: 0,
          alerts: [sensor],
          toProcess: [{ ...request, quantity: 5 }],
        },
        admin: { activeMembers: 5, lastBackup: null },
      },
      'GET /notifications': {
        ...pageOf([
          {
            id: 'n1',
            type: 'request_updated',
            subject: 'Station',
            status: 'approved',
            targetId: ID,
            readAt: null,
            createdAt: '2026-12-13T09:00:00.000Z',
          },
        ]),
        unread: 1,
      },
      'POST /notifications/read': undefined,
    });
    renderPage('');
    await screen.findByRole('link', { name: '2Anomalies ouvertes' });
    expect(screen.getByText(/Aucune sauvegarde enregistrée/)).toBeTruthy();
    expect(screen.getAllByText('Oscilloscope numérique (×5)').length).toBeGreaterThan(0);
    const notice = await screen.findByRole('link', { name: 'Demande validée : Station' });
    expect(notice.getAttribute('href')).toBe(`/materiel/demandes/${ID}`);
    click('Tout marquer comme lu');
    await waitFor(() =>
      expect(calls.some((call) => call.path === '/notifications/read')).toBe(true),
    );
  });

  it('n’affiche à un invité ni compteur personnel ni bloc de responsable', async () => {
    fakeApi('guest', {
      'GET /dashboard': { equipment: 23, myLoans: null, myRequests: null, lead: null, admin: null },
      'GET /notifications': { ...pageOf([]), unread: 0 },
    });
    renderPage('');
    await screen.findByText('Aucun avis.');
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Accueil',
      'Matériel',
      'Composants',
      '23Matériels',
    ]);
  });
});
