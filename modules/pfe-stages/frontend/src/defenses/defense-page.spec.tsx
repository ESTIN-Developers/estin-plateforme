import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openPage } from '../lib/paths';
import type { Session } from '../lib/session';
import { fakeApi, OFFICE, signedIn, STUDENT, TEACHER } from '../testing/fake-api';
import { defense, DEFENSE_ID, pdfFile, slot } from '../testing/pfe';
import { DefensePage } from './defense-page';
import type { Defense } from './types';

vi.mock('../lib/paths', async (original) => ({
  ...(await original<typeof import('../lib/paths')>()),
  openPage: vi.fn(),
}));

const BASE = `/api/v1/pfe-stages/defenses/${DEFENSE_ID}`;
const ACTIONS = [
  'Marquer comme tenue',
  'Déprogrammer',
  'Archiver le dossier',
  'Déposer le rapport',
];
const PRESIDENT: Session = { personId: 'ens-0009', name: 'Idir Saidi', roles: ['teacher'] };
const PAST = slot({ defenseId: DEFENSE_ID }, 2020);

function open(session: Session, shown: Defense, routes: Record<string, unknown> = {}) {
  let current = shown;
  const calls = fakeApi({ ...signedIn(session), [`GET ${BASE}`]: () => current, ...routes });
  render(<DefensePage params={{ id: DEFENSE_ID }} />);
  return { calls, become: (next: Defense) => (current = next) };
}

const offered = () => ACTIONS.filter((name) => screen.queryByRole('button', { name }));
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const inDialog = (name: string) =>
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }));
const shown = () => screen.findByRole('heading', { name: 'Rapport de soutenance' });

beforeEach(() => vi.mocked(openPage).mockClear());

describe('page d’une soutenance : actions selon le rôle et l’état', () => {
  it.each<[string, Session, Partial<Defense>, string[]]>([
    ['scolarité, programmée', OFFICE, {}, ['Marquer comme tenue', 'Déprogrammer']],
    ['président, programmée', PRESIDENT, {}, ['Marquer comme tenue']],
    ['encadrant, programmée', TEACHER, {}, []],
    ['étudiant, programmée', STUDENT, {}, []],
    ['président, tenue', PRESIDENT, { status: 'held' }, ['Déposer le rapport']],
    ['scolarité, tenue', OFFICE, { status: 'held' }, []],
    ['encadrant, tenue', TEACHER, { status: 'held' }, []],
    ['scolarité, rapport déposé', OFFICE, { status: 'report_submitted' }, ['Archiver le dossier']],
    ['président, rapport déposé', PRESIDENT, { status: 'report_submitted' }, ACTIONS.slice(3)],
    ['président, archivée', PRESIDENT, { status: 'archived' }, []],
    ['scolarité, archivée', OFFICE, { status: 'archived' }, []],
  ])('%s', async (_case, session, changes, expected) => {
    open(session, defense(changes));
    await shown();
    expect(offered()).toEqual(expected);
  });

  it('donne le jury avec ses rôles et la date à Alger', async () => {
    open(TEACHER, defense());
    await shown();
    expect(screen.getByText('Président du jury').nextSibling?.textContent).toBe('ens-0009');
    expect(screen.getByText('Examinateur').nextSibling?.textContent).toBe('ens-0011');
    expect(screen.getByText('Encadrant').nextSibling?.textContent).toBe('Meriem Lounis');
    expect(screen.getByText('09:00–10:30')).toBeTruthy();
  });

  it('mène un examinateur au dossier à évaluer', async () => {
    open(PRESIDENT, defense());
    await shown();
    const link = screen.getByRole('link', { name: 'Voir le dossier' });
    expect(link.getAttribute('href')).toBe(`/pfe-stages/dossiers/${defense().assignmentId}`);
  });

  it('ne laisse constater la tenue qu’à partir du début, en le disant', async () => {
    open(OFFICE, defense());
    const button = await screen.findByRole<HTMLButtonElement>('button', {
      name: 'Marquer comme tenue',
    });
    expect(button.disabled).toBe(true);
    expect(screen.getByText(/à partir du 20\/06\/2099 à 09:00/)).toBeTruthy();
  });

  it('constate la tenue après confirmation', async () => {
    const page = open(PRESIDENT, defense({ slot: PAST }), {
      [`POST ${BASE}/holding`]: () => {
        page.become(defense({ slot: PAST, status: 'held' }));
        return {};
      },
    });
    await shown();
    press('Marquer comme tenue');
    inDialog('Marquer comme tenue');
    const notice = await screen.findByText('Soutenance marquée comme tenue.');
    await waitFor(() => expect(document.activeElement?.contains(notice)).toBe(true));
    expect(await screen.findByRole('button', { name: 'Déposer le rapport' })).toBeTruthy();
  });

  it('déprogramme après avoir dit la conséquence, puis revient à la liste', async () => {
    const { calls } = open(OFFICE, defense(), { [`DELETE ${BASE}`]: undefined });
    await shown();
    press('Déprogrammer');
    expect(screen.getByRole('dialog').textContent).toContain('sont prévenues');
    inDialog('Déprogrammer');
    await waitFor(() => expect(openPage).toHaveBeenCalledWith('/soutenances'));
    expect(calls.map((call) => call.route)).toContain(`DELETE ${BASE}`);
  });

  it('archive le dossier après confirmation', async () => {
    const { calls } = open(OFFICE, defense({ status: 'report_submitted' }), {
      [`POST ${BASE}/archiving`]: {},
    });
    await shown();
    press('Archiver le dossier');
    inDialog('Archiver le dossier');
    expect(await screen.findByText('Dossier archivé.')).toBeTruthy();
    expect(calls.map((call) => call.route)).toContain(`POST ${BASE}/archiving`);
  });

  it('dépose le rapport et donne son lien de téléchargement', async () => {
    const report = {
      id: 'r1',
      version: 1,
      fileName: 'pv.pdf',
      size: 2048,
      sha256: 'b'.repeat(64),
      uploadedBy: 'ens-0009',
      createdAt: '2027-06-21T08:00:00.000Z',
    };
    const page = open(PRESIDENT, defense({ status: 'held' }), {
      [`POST ${BASE}/reports`]: () => {
        page.become(defense({ status: 'report_submitted', report }));
        return report;
      },
    });
    await shown();
    fireEvent.change(screen.getByLabelText(/^Rapport de soutenance : fichier/), {
      target: { files: [pdfFile('pv.pdf')] },
    });
    press('Déposer le rapport');
    expect(await screen.findByText('Rapport déposé.', { selector: 'div' })).toBeTruthy();
    const link = await screen.findByRole('link', { name: 'Télécharger pv.pdf (version 1)' });
    expect(link.getAttribute('href')).toBe(`${BASE}/reports/r1/content`);
  });
});
