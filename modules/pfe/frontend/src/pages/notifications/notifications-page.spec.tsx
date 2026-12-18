import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import { apiError, findAlert, notification, pageOf } from '../../testing/fixtures';
import { NOTIFICATIONS_READ_EVENT, type NotificationsReadDetail } from '../../ui';
import { NotificationsPage } from './notifications-page';

vi.mock('../../api');

const unread = notification();
const read = notification({
  id: 4,
  event: 'RAPPEL_PIECE',
  message: 'Pensez à déposer le rapport de plagiat du sujet PFE-2027-014.',
  link: null,
  read: true,
  createdAt: '2027-01-30T08:00:00Z',
});

// Annonces faites à la coque (nombre de non-lus de l'en-tête, N3-1).
const announced = vi.fn();
const onRead = (event: Event) => announced((event as CustomEvent<NotificationsReadDetail>).detail);

beforeEach(() => {
  vi.mocked(api.listNotifications).mockResolvedValue(pageOf([unread, read]));
  vi.mocked(api.markNotificationRead).mockResolvedValue(undefined);
  vi.mocked(api.markAllNotificationsRead).mockResolvedValue(undefined);
  announced.mockReset();
  window.addEventListener(NOTIFICATIONS_READ_EVENT, onRead);
});

afterEach(() => {
  window.removeEventListener(NOTIFICATIONS_READ_EVENT, onRead);
});

describe('page des avis', () => {
  it('affiche le titre et les avis de l’utilisateur', async () => {
    render(<NotificationsPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Avis');

    const table = await screen.findByRole('table', { name: 'Mes avis' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    const link = within(rows[0] as HTMLElement).getByRole('link', { name: unread.message });
    expect(link.getAttribute('href')).toBe('/pfe/etudiant/candidatures');
    expect(rows[0]?.textContent).toContain('Non lu');
    expect(rows[0]?.textContent).toContain('Décision sur une candidature');
    expect(rows[1]?.textContent).toContain(read.message);
    expect(rows[1]?.textContent).toContain('Lu');
    expect(rows[1]?.textContent).toContain('Rappel de pièce');
    expect(api.listNotifications).toHaveBeenCalledWith({ page: 1, pageSize: 30 });
  });

  it('la cote du texte d’un avis ne se coupe pas, lien ou non (M-1)', async () => {
    render(<NotificationsPage />);
    const table = await screen.findByRole('table', { name: 'Mes avis' });
    const [first, second] = within(table).getAllByRole('row').slice(1);
    const unbroken = (row: HTMLElement | undefined) =>
      [...(row?.querySelectorAll('.nobr') ?? [])].map((element) => element.textContent);
    expect(unread.message).toContain('PFE-2027-014');
    expect(unbroken(first)).toEqual(['PFE-2027-014']);
    expect(unbroken(second)).toEqual(['PFE-2027-014']);
  });

  it('n’affiche pas de lien qui sortirait du module', async () => {
    vi.mocked(api.listNotifications).mockResolvedValue(
      pageOf([notification({ link: 'javascript:alert(1)' })]),
    );
    render(<NotificationsPage />);
    const table = await screen.findByRole('table', { name: 'Mes avis' });
    expect(within(table).queryByRole('link')).toBeNull();
    expect(table.textContent).toContain(unread.message);
  });

  describe('« Marquer comme lu » (M-8)', () => {
    const second = notification({
      id: 6,
      message: 'Le sujet PFE-2027-020 est publié.',
      link: null,
      createdAt: '2027-01-31T08:00:00Z',
    });
    const status = () => screen.getByRole('status', { name: '' });

    it('recharge la liste ; focus sur le bouton de l’avis non lu suivant, annonce discrète', async () => {
      vi.mocked(api.listNotifications)
        .mockResolvedValueOnce(pageOf([unread, read, second]))
        .mockResolvedValueOnce(pageOf([{ ...unread, read: true }, read, second]));
      render(<NotificationsPage />);
      expect(status().textContent).toBe('');
      fireEvent.click(
        await screen.findByRole('button', { name: `Marquer comme lu\u00a0: ${unread.message}` }),
      );
      await waitFor(() => expect(api.markNotificationRead).toHaveBeenCalledWith(5));
      await waitFor(() => expect(api.listNotifications).toHaveBeenCalledTimes(2));
      const next = screen.getByRole('button', {
        name: `Marquer comme lu\u00a0: ${second.message}`,
      });
      await waitFor(() => expect(document.activeElement).toBe(next));
      // Pas de bandeau en tête de page : une annonce polie, visuellement masquée.
      expect(document.querySelector('[data-tone="success"]')).toBeNull();
      expect(status().textContent).toBe('Avis marqué comme lu.');
      expect(status().className).toBe('vh');
    });

    it('dernier avis non lu : focus sur le titre de la liste', async () => {
      vi.mocked(api.listNotifications)
        .mockResolvedValueOnce(pageOf([unread, read]))
        .mockResolvedValueOnce(pageOf([{ ...unread, read: true }, read]));
      render(<NotificationsPage />);
      fireEvent.click(await screen.findByRole('button', { name: /^Marquer comme lu/ }));
      const heading = await screen.findByRole('heading', { level: 2, name: 'Mes avis' });
      await waitFor(() => expect(document.activeElement).toBe(heading));
      expect(screen.queryByRole('button', { name: /^Marquer comme lu/ })).toBeNull();
      expect(document.querySelector('[data-tone="success"]')).toBeNull();
      expect(status().textContent).toBe('Avis marqué comme lu.');
    });

    it('annonce à l’en-tête un avis lu de plus (N3-1)', async () => {
      render(<NotificationsPage />);
      fireEvent.click(await screen.findByRole('button', { name: /^Marquer comme lu/ }));
      await waitFor(() => expect(announced).toHaveBeenCalledOnce());
      expect(announced).toHaveBeenCalledWith({ marked: 1 });
    });

    it('un avis non lu plus haut dans la liste n’est pas « suivant » : focus sur le titre', async () => {
      vi.mocked(api.listNotifications)
        .mockResolvedValueOnce(pageOf([second, unread]))
        .mockResolvedValueOnce(pageOf([second, { ...unread, read: true }]));
      render(<NotificationsPage />);
      fireEvent.click(
        await screen.findByRole('button', { name: `Marquer comme lu\u00a0: ${unread.message}` }),
      );
      const heading = await screen.findByRole('heading', { level: 2, name: 'Mes avis' });
      await waitFor(() => expect(document.activeElement).toBe(heading));
    });
  });

  it('marque tous les avis comme lus', async () => {
    render(<NotificationsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Tout marquer comme lu' }));
    await waitFor(() => expect(api.markAllNotificationsRead).toHaveBeenCalledOnce());
    await waitFor(() => expect(api.listNotifications).toHaveBeenCalledTimes(2));
    const done = await findAlert('success', 'Tous les avis sont marqués comme lus.');
    await waitFor(() => expect(document.activeElement).toBe(done));
    // L'en-tête n'affiche plus de non-lus (N3-1).
    expect(announced).toHaveBeenCalledOnce();
    expect(announced).toHaveBeenCalledWith({ marked: 'all' });
  });

  it('affiche l’erreur de chargement dans une alerte', async () => {
    vi.mocked(api.listNotifications).mockRejectedValue(
      apiError(422, 'VALIDATION_FAILED', 'Le numéro de page est invalide.'),
    );
    render(<NotificationsPage />);
    await findAlert('error', 'Le numéro de page est invalide.');
  });

  it('affiche l’erreur d’un marquage dans une alerte', async () => {
    vi.mocked(api.markNotificationRead).mockRejectedValue(
      apiError(404, 'RESOURCE_NOT_FOUND', 'Avis introuvable.'),
    );
    render(<NotificationsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /^Marquer comme lu/ }));
    const error = await findAlert('error', 'Avis introuvable.');
    await waitFor(() => expect(document.activeElement).toBe(error));
    // Rien n'est lu : l'en-tête garde son nombre.
    expect(announced).not.toHaveBeenCalled();
  });

  it('propose les pages suivantes', async () => {
    vi.mocked(api.listNotifications).mockResolvedValue(pageOf([unread], 1, 3));
    render(<NotificationsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Page suivante' }));
    await waitFor(() =>
      expect(api.listNotifications).toHaveBeenLastCalledWith({ page: 2, pageSize: 30 }),
    );
  });
});
