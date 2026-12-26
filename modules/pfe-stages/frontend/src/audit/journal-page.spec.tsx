import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { fakeApi, OFFICE, signedIn, TEACHER } from '../testing/fake-api';
import { directory, teacher } from '../testing/pfe';
import { JournalPage } from './journal-page';
import type { AuditEvent } from './types';

const LOG = 'GET /api/v1/pfe-stages/audit-events';

const event = (changes: Partial<AuditEvent>): AuditEvent => ({
  id: 'e1',
  actorId: 'adm-0001',
  action: 'subject_rejected',
  entityType: 'subject',
  entityId: 's1',
  details: { title: 'Vision', reason: 'Hors programme.' },
  createdAt: '2027-03-01T08:00:00.000Z',
  ...changes,
});

const unscheduled = event({
  id: 'e2',
  actorId: 'adm-0002',
  action: 'defense_unscheduled',
  entityType: 'defense',
  entityId: 'd1',
  details: { title: 'Vision', studentId: 'etu-0001' },
});

const names = {
  'GET /api/v1/core-data/teachers?active=true&pageSize=100&page=1': directory([
    teacher('ens-0010', 'Meriem', 'Lounis'),
  ]),
  'GET /api/v1/core-data/students?ids=etu-0001&pageSize=100': directory([
    { id: 'etu-0001', firstName: 'Karim', lastName: 'Ouali' },
  ]),
};

function open(routes: Record<string, unknown> = {}) {
  const calls = fakeApi({
    ...signedIn(OFFICE),
    ...names,
    [LOG]: { items: [event({}), unscheduled], nextCursor: null },
    ...routes,
  });
  render(<JournalPage />);
  return calls;
}
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const asked = (calls: ReturnType<typeof open>) =>
  calls.filter((call) => call.route.startsWith(LOG)).map((call) => call.route.slice(LOG.length));

describe('journal', () => {
  it('réservé à la scolarité', async () => {
    fakeApi(signedIn(TEACHER));
    render(<JournalPage />);
    expect(await screen.findByText('Accès réservé')).toBeTruthy();
  });

  it('dit qui a fait quoi, avec le motif et le lien vers l’élément', async () => {
    open();
    const link = await screen.findByRole('link', {
      name: 'Sofiane Scolarité a refusé le sujet « Vision ».',
    });
    expect(link.getAttribute('href')).toBe('/pfe-stages/sujets/s1');
    expect(screen.getByText('Motif : Hors programme.')).toBeTruthy();
  });

  it('ne mène pas à une soutenance déprogrammée', async () => {
    open();
    const sentence = await screen.findByText(
      'La scolarité a déprogrammé la soutenance de Karim Ouali.',
    );
    expect(sentence.querySelector('a')).toBeNull();
  });

  it('filtre par jours d’Alger, le dernier jour compris', async () => {
    const calls = open();
    await screen.findByRole('link', { name: /a refusé/ });
    change('Action', 'subject_rejected');
    change('Du', '2027-03-01');
    change('Au', '2027-03-31');
    await waitFor(() =>
      expect(asked(calls).at(-1)).toBe(
        '?action=subject_rejected&from=2027-02-28T23%3A00%3A00.000Z&to=2027-03-31T23%3A00%3A00.000Z',
      ),
    );
  });

  it('avance par curseur, revient au début, et repart du début quand un filtre change', async () => {
    const calls = open({
      [LOG]: { items: [event({})], nextCursor: 'e1' },
      [`${LOG}?cursor=e1`]: { items: [event({ id: 'old' })], nextCursor: null },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Page suivante' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Revenir aux plus récentes' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Page suivante' }));
    await screen.findByRole('button', { name: 'Revenir aux plus récentes' });
    change('Élément', 'subject');
    await waitFor(() => expect(asked(calls).at(-1)).toBe('?entityType=subject'));
  });

  it('propose les enseignants et les personnes affichées', async () => {
    const calls = open();
    expect(await screen.findByRole('option', { name: 'Dr Meriem Lounis' })).toBeTruthy();
    expect(await screen.findByRole('option', { name: 'La scolarité' })).toBeTruthy();
    change('Personne', 'adm-0002');
    await waitFor(() => expect(asked(calls).at(-1)).toBe('?actorId=adm-0002'));
  });

  it('dit que le journal est vide', async () => {
    open({ [LOG]: { items: [], nextCursor: null } });
    expect(await screen.findByText('Le journal est vide.')).toBeTruthy();
  });
});
