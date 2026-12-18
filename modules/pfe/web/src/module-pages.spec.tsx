import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pfeModule } from '@estin/pfe-frontend';
import AccessDeniedPage, { metadata as accessDeniedMetadata } from './app/acces-refuse/page';
import PfePage, { generateMetadata } from './app/pfe/[[...path]]/page';
import { PageAccessDenied } from './frame/access-denied';
import { resolvePfePage } from './module-pages';
import { fakeJwt, testSession } from './testing/tokens';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  usePathname: () => '/acces-refuse',
}));

// Personne connectée (rôles du jeton d'accès) : la scolarité par défaut, qui ouvre ses pages.
const signedIn = vi.hoisted(() => ({ roles: ['administration'] as string[] }));
vi.mock('./auth/server-session', () => ({
  currentSession: async () =>
    testSession({ accessToken: fakeJwt({ person_id: 'x-0001', roles: signedIn.roles }) }),
}));
afterEach(() => {
  signedIn.roles = ['administration'];
});

const pageOf = (path: string) => pfeModule.pages.find((page) => page.path === path);
const props = (path?: string[]) => ({ params: Promise.resolve(path ? { path } : {}) });

describe('pages du module sous /pfe', () => {
  it('résout l’accueil, une page et une page à paramètre du manifeste', () => {
    expect(resolvePfePage([])?.page).toBe(pageOf(''));
    expect(resolvePfePage(['etudiant', 'sujets'])?.page).toBe(pageOf('etudiant/sujets'));
    expect(resolvePfePage(['enseignant', 'sujets', 'nouveau'])?.page).toBe(
      pageOf('enseignant/sujets/nouveau'),
    );
    expect(resolvePfePage(['etudiant', 'sujets', 'PFE-2027-014'])).toMatchObject({
      page: pageOf('etudiant/sujets/:ref'),
      params: { ref: 'PFE-2027-014' },
    });
    expect(resolvePfePage(['inconnu'])).toBeUndefined();
  });

  describe('pages d’un autre espace : accès refusé, sans rendre la page (N-1)', () => {
    it('un étudiant sur une page de la scolarité ou de l’enseignant', async () => {
      signedIn.roles = ['student'];
      for (const path of [
        ['administration', 'soutenances', 'S-0001'],
        ['enseignant', 'sujets'],
      ]) {
        const element = await PfePage(props(path));
        expect(element.type).toBe(PageAccessDenied);
        expect(await generateMetadata(props(path))).toEqual({ title: 'Accès refusé' });
      }
      // Ses pages, l'accueil et les avis restent ouverts.
      expect((await PfePage(props(['etudiant', 'pfe']))).type).toBe(
        pageOf('etudiant/pfe')?.component,
      );
      expect((await PfePage(props(['avis']))).type).toBe(pageOf('avis')?.component);
      expect((await PfePage(props())).type).toBe(pageOf('')?.component);
    });

    it('enseignant ou chef de département : les pages de l’enseignant, pas celles de l’étudiant', async () => {
      for (const roles of [['teacher'], ['department-head']]) {
        signedIn.roles = roles;
        expect((await PfePage(props(['enseignant', 'jurys']))).type).toBe(
          pageOf('enseignant/jurys')?.component,
        );
        expect((await PfePage(props(['etudiant', 'candidatures']))).type).toBe(PageAccessDenied);
        expect((await PfePage(props(['administration', 'journal']))).type).toBe(PageAccessDenied);
      }
    });

    it('un seul rôle qui correspond suffit (compte à plusieurs rôles)', async () => {
      signedIn.roles = ['administration', 'teacher'];
      expect((await PfePage(props(['enseignant', 'sujets']))).type).toBe(
        pageOf('enseignant/sujets')?.component,
      );
      expect((await PfePage(props(['administration', 'affectations']))).type).toBe(
        pageOf('administration/affectations')?.component,
      );
      expect((await PfePage(props(['etudiant', 'sujets']))).type).toBe(PageAccessDenied);
    });

    it('chemin inconnu : toujours la page introuvable', async () => {
      signedIn.roles = ['student'];
      await expect(PfePage(props(['administration', 'inconnu']))).rejects.toThrow('NEXT_NOT_FOUND');
    });

    it('même texte que /acces-refuse, lien vers l’accueil de la personne', () => {
      const html = renderToStaticMarkup(<PageAccessDenied />);
      expect(html).toContain('<h1>Vous n&#x27;avez pas accès à cette page</h1>');
      expect(html).toContain(
        'Chaque espace est réservé à son profil\u00a0: étudiant, enseignant ou scolarité.',
      );
      expect(html).toContain(
        'Si vous pensez que c&#x27;est une erreur, adressez-vous à la scolarité.',
      );
      expect(html).toContain('<a class="btn btn-primary" href="/pfe">Revenir à mon espace</a>');
      // Aucune action de la page refusée.
      expect(html).not.toContain('<button');
      expect(html).not.toContain('<form');
    });

    it('/acces-refuse garde les mêmes phrases et le même titre d’onglet', async () => {
      signedIn.roles = [];
      const html = renderToStaticMarkup(await AccessDeniedPage());
      expect(html).toContain(
        'Chaque espace est réservé à son profil\u00a0: étudiant, enseignant ou scolarité.',
      );
      expect(html).toContain(
        'Si vous pensez que c&#x27;est une erreur, adressez-vous à la scolarité.',
      );
      expect(accessDeniedMetadata).toEqual({ title: 'Accès refusé' });
    });
  });

  it('rend le composant de la page, avec ses paramètres, et son titre', async () => {
    signedIn.roles = ['administration', 'student'];
    const element = await PfePage(props(['administration', 'soutenances', 'SOU-0001']));
    expect(element.type).toBe(pageOf('administration/soutenances/:ref')?.component);
    expect(element.props).toEqual({ params: { ref: 'SOU-0001' } });
    expect(await generateMetadata(props(['etudiant', 'pfe']))).toEqual({ title: 'Mon PFE' });
    expect((await PfePage(props())).type).toBe(pageOf('')?.component);
  });

  it('répond par la page introuvable pour un chemin inconnu', async () => {
    await expect(PfePage(props(['etudiant', 'inconnu']))).rejects.toThrow('NEXT_NOT_FOUND');
    // Titre de l'onglet : « Page introuvable · Gestion des PFE » (gabarit du layout racine).
    expect(await generateMetadata(props(['inconnu']))).toEqual({ title: 'Page introuvable' });
  });

  it('paramètre mal encodé (/pfe/etudiant/sujets/%25, segment « % ») : page introuvable, pas 500', async () => {
    await expect(PfePage(props(['etudiant', 'sujets', '%']))).rejects.toThrow('NEXT_NOT_FOUND');
    expect(await generateMetadata(props(['etudiant', 'sujets', '%']))).toEqual({
      title: 'Page introuvable',
    });
  });
});
