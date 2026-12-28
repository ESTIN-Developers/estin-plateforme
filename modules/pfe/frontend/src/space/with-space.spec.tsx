// @vitest-environment node
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCurrentUser } from '@estin/identity-web/next';
import { ANY_ROLE, type ModulePage } from '../ui';
import { withSpace } from './with-space';

vi.mock('@estin/identity-web/next', () => ({ getCurrentUser: vi.fn() }));

const Body = vi.fn(({ params }: { params: Record<string, string> }) => <p>Page {params['ref']}</p>);
const page = (path: string, roles: ModulePage['roles']): ModulePage => ({
  path,
  title: 'Titre',
  component: Body,
  roles,
});

const signIn = (...roles: string[]) =>
  vi.mocked(getCurrentUser).mockResolvedValue({ roles } as never);

async function html(modulePage: ModulePage, params: Record<string, string> = {}) {
  const Component = withSpace(modulePage).component as (props: {
    params: Record<string, string>;
  }) => Promise<ReactElement>;
  return renderToStaticMarkup(await Component({ params }));
}

describe('withSpace', () => {
  beforeEach(() => {
    Body.mockClear();
  });

  it('rend la page d’un de ses rôles, sous les liens de son espace, page courante signalée', async () => {
    signIn('student');
    const result = await html(page('etudiant/sujets/:ref', ['student']), { ref: 'PFE-2027-014' });
    expect(result).toContain('Page PFE-2027-014');
    expect(result).toContain('aria-label="Espace étudiant"');
    expect(result.match(/aria-current="page"/g)).toHaveLength(1);
    expect(result).toMatch(/aria-current="page"[^>]*>Sujets de PFE</);
  });

  it('ne rend pas la page d’un autre rôle : refus et retour à son espace (N-1)', async () => {
    signIn('student');
    const result = await html(page('administration/sujets', ['administration']));
    expect(Body).not.toHaveBeenCalled();
    expect(result).toContain('Vous n&#x27;avez pas accès à cette page');
    expect(result).toContain('href="/pfe"');
  });

  it('sans rôle ou sans session : aucune page, même ouverte à tous', async () => {
    for (const user of [undefined, { roles: [] }]) {
      vi.mocked(getCurrentUser).mockResolvedValue(user as never);
      const result = await html(page('', ANY_ROLE));
      expect(result).toContain('aucun rôle dans la gestion des PFE');
      expect(result).not.toContain('<nav');
    }
    expect(Body).not.toHaveBeenCalled();
  });

  it('un chef de département a l’espace enseignant ; l’accueil n’est courant que sur l’accueil', async () => {
    signIn('teacher', 'department-head');
    const home = await html(page('', ANY_ROLE));
    expect(home).toContain('aria-label="Espace enseignant"');
    expect(home).toMatch(/aria-current="page"[^>]*>Accueil PFE</);
    expect(await html(page('avis', ANY_ROLE))).toMatch(/aria-current="page"[^>]*>Avis</);
  });
});
