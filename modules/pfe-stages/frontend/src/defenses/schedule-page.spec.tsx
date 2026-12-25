import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { apiFailure, fakeApi, invalidFields, OFFICE, signedIn, TEACHER } from '../testing/fake-api';
import {
  completeFile,
  defense,
  DEFENSE_ID,
  directory,
  FILE_ID,
  pfeFile,
  slot,
  teacher,
} from '../testing/pfe';
import { SchedulePage } from './schedule-page';

const FILE = `GET /api/v1/pfe-stages/files/${FILE_ID}`;
const DEFENSE = `/api/v1/pfe-stages/defenses/${DEFENSE_ID}`;
const SCHEDULE = 'POST /api/v1/pfe-stages/defenses';

/** Fiche lue par identifiant : le référentiel est interrogé sur les actifs puis les autres. */
const named = (collection: string, id: string, entry: unknown) =>
  Object.fromEntries(
    ['true', 'false'].map((active) => [
      `GET /api/v1/core-data/${collection}?ids=${id}&pageSize=100&active=${active}`,
      directory(active === 'true' ? [entry] : []),
    ]),
  );

const routes = {
  ...signedIn(OFFICE),
  [FILE]: completeFile(),
  'GET /api/v1/pfe-stages/defense-slots?free=true': {
    items: [slot({ id: 'free' }), slot({ id: 'past' }, 2020)],
  },
  'GET /api/v1/core-data/teachers?active=true&pageSize=100&page=1': directory([
    teacher('ens-0009', 'Idir', 'Saidi'),
    teacher('ens-0010', 'Meriem', 'Lounis'),
    teacher('ens-0011', 'Amel', 'Haddad'),
  ]),
};

const open = (more: Record<string, unknown> = {}) => {
  const calls = fakeApi({ ...routes, ...more });
  render(<SchedulePage params={{ id: FILE_ID }} />);
  return calls;
};

const select = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const options = (label: RegExp) =>
  within(screen.getByLabelText(label))
    .getAllByRole<HTMLOptionElement>('option')
    .map((option) => option.value);
const ready = () => screen.findByLabelText(/^Plage/);
const fill = () => {
  select(/^Plage/, 'free');
  select(/^Président du jury/, 'ens-0009');
  select(/^Second examinateur/, 'ens-0011');
};
const submit = (name = 'Programmer la soutenance') =>
  fireEvent.click(screen.getByRole('button', { name }));

describe('programmation d’une soutenance', () => {
  it('ne propose jamais l’encadrant, ni une plage commencée', async () => {
    open();
    await ready();
    expect(options(/^Président du jury/)).toEqual(['', 'ens-0011', 'ens-0009']);
    expect(options(/^Second examinateur/)).not.toContain('ens-0010');
    expect(options(/^Plage/)).toEqual(['', 'free']);
    expect(screen.getAllByText(/membre de droit/)).toHaveLength(1);
  });

  it('envoie la plage et les deux examinateurs, puis mène à la soutenance', async () => {
    const calls = open({ [SCHEDULE]: defense() });
    await ready();
    fill();
    submit();
    const notice = await screen.findByText(/les convocations sont envoyées\./);
    await waitFor(() => expect(document.activeElement?.contains(notice)).toBe(true));
    expect(calls.find((call) => call.route === SCHEDULE)?.body).toEqual({
      assignmentId: FILE_ID,
      slotId: 'free',
      examiners: [
        { teacherId: 'ens-0009', role: 'president' },
        { teacherId: 'ens-0011', role: 'member' },
      ],
    });
    expect(screen.getByRole('link', { name: 'Voir la soutenance' }).getAttribute('href')).toBe(
      `/pfe-stages/soutenances/${DEFENSE_ID}`,
    );
  });

  it('nomme chaque conflit avec la salle et les heures', async () => {
    const clash = {
      defenseId: 'other',
      roomId: 'sal-b101',
      startsAt: '2099-06-20T08:00:00.000Z',
      endsAt: '2099-06-20T09:30:00.000Z',
    };
    open({
      [SCHEDULE]: apiFailure(409, 'PFE_STAGES_DEFENSE_CONFLICT', 'Conflit.', {
        conflicts: [
          { ...clash, kind: 'room', personId: null, role: null },
          { ...clash, kind: 'jury', personId: 'ens-0009', role: 'president' },
        ],
      }),
      ...named('teachers', 'ens-0009', teacher('ens-0009', 'Idir', 'Saidi')),
      ...named('rooms', 'sal-b101', { id: 'sal-b101', label: 'Salle B101' }),
    });
    await ready();
    fill();
    submit();
    expect(await screen.findByText('Conflit de planning')).toBeTruthy();
    expect(
      await screen.findByText(/Salle B101 : salle déjà occupée le 20\/06\/2099 de 09:00 à 10:30\./),
    ).toBeTruthy();
    expect(
      screen.getByText(/Dr Idir Saidi participe déjà .*\(président du jury\).*Salle B101\./),
    ).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Voir cette soutenance' })).toHaveLength(2);
  });

  it('montre les erreurs de champ de l’API et n’envoie que les examinateurs choisis', async () => {
    const calls = open({
      [SCHEDULE]: invalidFields({ examiners: 'Choisissez deux examinateurs.' }),
    });
    await ready();
    select(/^Président du jury/, 'ens-0009');
    submit();
    await screen.findByText('Choisissez deux examinateurs.');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText(/^Second examinateur/)),
    );
    expect(calls.find((call) => call.route === SCHEDULE)?.body).toMatchObject({
      examiners: [{ teacherId: 'ens-0009', role: 'president' }],
    });
  });

  it('modifie une soutenance programmée, préremplie, par PUT', async () => {
    const calls = open({
      [FILE]: completeFile({ defenseId: DEFENSE_ID }),
      [`GET ${DEFENSE}`]: defense(),
      [`PUT ${DEFENSE}`]: defense(),
    });
    await ready();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Modifier la soutenance');
    expect(screen.getByLabelText<HTMLSelectElement>(/^Plage/).value).toBe('slot-1');
    expect(screen.getByLabelText<HTMLSelectElement>(/^Président du jury/).value).toBe('ens-0009');
    submit('Enregistrer les modifications');
    expect(await screen.findByText('Modifications enregistrées.')).toBeTruthy();
    expect(calls.find((call) => call.route === `PUT ${DEFENSE}`)?.body).toMatchObject({
      slotId: 'slot-1',
    });
  });

  it('refuse de modifier une soutenance qui a eu lieu', async () => {
    open({
      [FILE]: completeFile({ defenseId: DEFENSE_ID }),
      [`GET ${DEFENSE}`]: defense({ status: 'held' }),
    });
    expect(await screen.findByText(/elle ne peut plus être modifiée/)).toBeTruthy();
    expect(screen.queryByLabelText(/^Plage/)).toBeNull();
  });

  it('dit ce qui manque à un dossier incomplet, sans formulaire', async () => {
    open({ [FILE]: pfeFile({ missingDocuments: ['thesis'] }) });
    expect(await screen.findByText(/Incomplet : mémoire manquant\./)).toBeTruthy();
    expect(screen.queryByLabelText(/^Plage/)).toBeNull();
  });

  it('envoie ouvrir une plage quand aucune n’est libre', async () => {
    open({ 'GET /api/v1/pfe-stages/defense-slots?free=true': { items: [] } });
    expect(await screen.findByRole('link', { name: /Ouvrez une plage/ })).toBeTruthy();
  });

  it('est réservée à la scolarité', async () => {
    const calls = fakeApi(signedIn(TEACHER));
    render(<SchedulePage params={{ id: FILE_ID }} />);
    expect(await screen.findByText('Votre rôle ne donne pas accès à cette page.')).toBeTruthy();
    expect(calls.map((call) => call.route)).not.toContain(FILE);
  });
});
