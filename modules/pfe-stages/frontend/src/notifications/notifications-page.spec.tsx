import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { fakeApi, signedIn, TEACHER } from '../testing/fake-api';
import { NotificationsPage } from './notifications-page';
import type { Inbox, Notification } from './types';

const entry = (id: string, read: boolean): Notification => ({
  id,
  type: 'subject_approved',
  params: { title: `Sujet ${id}` },
  link: `/sujets/${id}`,
  read,
  createdAt: '2026-12-01T09:00:00.000Z',
});

function inbox(items: Notification[]) {
  let current: Inbox = { items, unreadCount: items.filter((item) => !item.read).length };
  const calls = fakeApi({
    ...signedIn(TEACHER),
    'GET /api/v1/pfe-stages/notifications': () => current,
    'POST /api/v1/pfe-stages/notifications/a/read': () => {
      current = { items: [entry('a', true), entry('b', true)], unreadCount: 0 };
    },
    'POST /api/v1/pfe-stages/notifications/read': () => {
      current = { items: [entry('a', true), entry('b', true)], unreadCount: 0 };
    },
  });
  render(<NotificationsPage />);
  return calls;
}

describe('page des avis', () => {
  it('lie chaque avis à sa page et marque un avis comme lu', async () => {
    inbox([entry('a', false), entry('b', true)]);
    const link = await screen.findByRole('link', {
      name: 'Votre sujet « Sujet a » est validé et publié.',
    });
    expect(link.getAttribute('href')).toBe('/pfe-stages/sujets/a');
    expect(screen.getByText('1 avis non lu.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Marquer comme lu' })).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Marquer comme lu' }));
    await screen.findByText('Tout est lu.');
    expect(document.activeElement).toBe(link);
    expect(screen.getByRole('link', { name: 'Avis' })).toBeTruthy();
  });

  it('marque tout comme lu et met le compteur à jour', async () => {
    const calls = inbox([entry('a', false), entry('b', false)]);
    expect(await screen.findByRole('link', { name: 'Avis (2)' })).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Tout marquer comme lu' }));
    await screen.findByText('Tout est lu.');
    expect(calls.some((c) => c.route === 'POST /api/v1/pfe-stages/notifications/read')).toBe(true);
    expect(screen.getByRole('link', { name: 'Avis' })).toBeTruthy();
  });

  it('marque comme lu l’avis qu’on ouvre', async () => {
    const calls = inbox([entry('a', false)]);
    const link = await screen.findByRole('link', { name: /Sujet a/ });
    link.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(link);
    await waitFor(() =>
      expect(calls.map((c) => c.route)).toContain('POST /api/v1/pfe-stages/notifications/a/read'),
    );
  });

  it('dit quand il n’y a aucun avis', async () => {
    inbox([]);
    expect(await screen.findByText(/Aucun avis/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tout marquer comme lu' })).toBeNull();
  });
});
