import { useUnreadNotifications } from '@estin/pfe-frontend/ui';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationsLink } from './nav-links';

// Nombre suivi par le kit (avis marqués comme lus sur la page des avis, sans rechargement).
const tracked = vi.hoisted(() => ({ unread: undefined as number | undefined }));
vi.mock('next/navigation', () => ({ usePathname: () => '/pfe/avis' }));
vi.mock('@estin/pfe-frontend/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@estin/pfe-frontend/ui')>()),
  useUnreadNotifications: vi.fn(() => tracked.unread),
}));

const render = (unread: number | undefined) =>
  renderToStaticMarkup(<NotificationsLink href="/pfe/avis" home="/pfe" unread={unread} />);

beforeEach(() => {
  vi.mocked(useUnreadNotifications).mockClear();
});

describe('lien « Avis » de l’en-tête : non-lus suivis sans rechargement (N3-1)', () => {
  it('part du nombre du serveur', () => {
    tracked.unread = 2;
    render(2);
    expect(useUnreadNotifications).toHaveBeenCalledWith(2);
  });

  it('affiche le nombre suivi, accordé : « 1 non lu », « 3 non lus »', () => {
    tracked.unread = 1;
    expect(render(2)).toBe(
      '<a class="avis" href="/pfe/avis" aria-current="page">Avis<span class="count">1<span class="vh"> non lu</span></span></a>',
    );
    tracked.unread = 3;
    expect(render(2)).toContain('<span class="count">3<span class="vh"> non lus</span></span>');
  });

  it('plus de nombre une fois tous les avis lus', () => {
    tracked.unread = 0;
    expect(render(2)).toBe('<a class="avis" href="/pfe/avis" aria-current="page">Avis</a>');
  });
});
