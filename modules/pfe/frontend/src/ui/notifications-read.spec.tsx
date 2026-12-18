import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  NOTIFICATIONS_READ_EVENT,
  announceNotificationsRead,
  unreadAfterRead,
  useUnreadNotifications,
  type NotificationsReadDetail,
} from './index';

describe('avis marqués comme lus, annoncés à la coque (N3-1)', () => {
  it('annonce sur window le nombre d’avis marqués, ou tous', () => {
    const listener = vi.fn();
    window.addEventListener(NOTIFICATIONS_READ_EVENT, listener);
    announceNotificationsRead(1);
    announceNotificationsRead('all');
    window.removeEventListener(NOTIFICATIONS_READ_EVENT, listener);
    const details = listener.mock.calls.map(
      ([event]) => (event as CustomEvent<NotificationsReadDetail>).detail,
    );
    expect(details).toEqual([{ marked: 1 }, { marked: 'all' }]);
  });

  it('nombre de non-lus après l’annonce : diminué, jamais négatif, 0 après « tous »', () => {
    expect(unreadAfterRead(2, { marked: 1 })).toBe(1);
    expect(unreadAfterRead(1, { marked: 1 })).toBe(0);
    expect(unreadAfterRead(1, { marked: 3 })).toBe(0);
    expect(unreadAfterRead(5, { marked: 'all' })).toBe(0);
    // Nombre inconnu (compteurs indisponibles) : toujours inconnu, jamais un nombre inventé.
    expect(unreadAfterRead(undefined, { marked: 1 })).toBeUndefined();
    expect(unreadAfterRead(undefined, { marked: 'all' })).toBeUndefined();
    // Annonce sans détail valable : nombre inchangé.
    expect(unreadAfterRead(2, undefined)).toBe(2);
    expect(unreadAfterRead(2, { marked: -1 })).toBe(2);
    expect(unreadAfterRead(2, { marked: 1.5 })).toBe(2);
    expect(unreadAfterRead(2, { marked: 'tout' } as unknown as NotificationsReadDetail)).toBe(2);
  });

  it('useUnreadNotifications suit les annonces de la page des avis', () => {
    const { result } = renderHook(() => useUnreadNotifications(2));
    expect(result.current).toBe(2);
    act(() => announceNotificationsRead(1));
    expect(result.current).toBe(1);
    act(() => announceNotificationsRead(1));
    expect(result.current).toBe(0);
    act(() => announceNotificationsRead(1));
    expect(result.current).toBe(0);
  });

  it('useUnreadNotifications : « tous » ramène à 0', () => {
    const { result } = renderHook(() => useUnreadNotifications(4));
    act(() => announceNotificationsRead('all'));
    expect(result.current).toBe(0);
  });

  it('useUnreadNotifications : un nouveau nombre du serveur remplace le suivi', () => {
    const { result, rerender } = renderHook(({ unread }) => useUnreadNotifications(unread), {
      initialProps: { unread: 3 as number | undefined },
    });
    act(() => announceNotificationsRead(1));
    expect(result.current).toBe(2);
    rerender({ unread: 5 });
    expect(result.current).toBe(5);
    act(() => announceNotificationsRead(1));
    expect(result.current).toBe(4);
    rerender({ unread: undefined });
    expect(result.current).toBeUndefined();
  });

  it('useUnreadNotifications cesse d’écouter une fois démonté', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const { unmount } = renderHook(() => useUnreadNotifications(1));
    unmount();
    expect(remove).toHaveBeenCalledWith(NOTIFICATIONS_READ_EVENT, expect.any(Function));
    remove.mockRestore();
  });
});
