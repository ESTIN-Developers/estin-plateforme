import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Espace } from './espace';
import { menuFor } from './menu';
import { isActive } from './nav-links';

const pathname = vi.hoisted(() => ({ current: '/pfe' }));
vi.mock('next/navigation', () => ({ usePathname: () => pathname.current }));

function render(path: string) {
  pathname.current = path;
  return renderToStaticMarkup(
    <Espace
      space="teacher"
      user={{ personId: 'ens-0009', name: 'Idir Saidi', roles: ['teacher', 'department-head'] }}
      menu={menuFor('teacher', { applications: 5 })}
      unread={3}
    >
      <p>Contenu</p>
    </Espace>,
  );
}

const current = (html: string) =>
  [...html.matchAll(/<a href="([^"]+)" aria-current="page"/g)].map((match) => match[1]);

describe('coquille d’un espace', () => {
  it('en-tête : marque, avis non lus, menu du compte (nom, rôle, déconnexion)', () => {
    const html = render('/pfe');
    expect(html).toContain('class="app-header"');
    expect(html).toContain('ESTIN · Gestion des PFE');
    expect(html).toContain('/logos/pfe-logo-court-inverse.svg');
    // Logo toujours visible : chargé tout de suite, jamais en différé.
    const logo = html.match(/<img[^>]*pfe-logo-court-inverse[^>]*>/)?.[0] ?? '';
    expect(logo).not.toContain('loading="lazy"');
    expect(html).toContain(
      '<link rel="preload" as="image" href="/logos/pfe-logo-court-inverse.svg"/>',
    );
    expect(html).toMatch(/<a class="avis" href="\/pfe\/avis">Avis<span class="count">3/);
    expect(html).toContain('<b>Idir Saidi</b><span>chef de département</span>');
    expect(html).toContain('<form action="/auth/logout" method="post">');
    expect(html).toContain('Se déconnecter');
    expect(html).toContain('<a class="skip" href="#main">Aller au contenu</a>');
  });

  it('écran étroit : bouton « Menu », dernier de l’en-tête, fermé, qui commande le menu', () => {
    const html = render('/pfe');
    const header = html.match(/<header class="app-header">.*<\/header>/)?.[0] ?? '';
    expect(header).toMatch(
      /<button type="button" class="nav-toggle" aria-expanded="false" aria-controls="app-nav">.*<span class="nav-toggle-label">Menu<\/span><\/button><\/span><\/header>$/,
    );
    expect(html).toContain('<nav class="app-nav" id="app-nav"');
  });

  it('avis non lus : « 1 non lu » au singulier, « 3 non lus » au pluriel (N-7)', () => {
    expect(render('/pfe')).toContain(
      '<span class="count">3<span class="vh"> non lus</span></span>',
    );
    pathname.current = '/pfe';
    const one = renderToStaticMarkup(
      <Espace
        space="teacher"
        user={{ personId: 'ens-0009', name: 'Idir Saidi', roles: ['teacher'] }}
        menu={menuFor('teacher', {})}
        unread={1}
      >
        <p>Contenu</p>
      </Espace>,
    );
    expect(one).toContain('<span class="count">1<span class="vh"> non lu</span></span>');
  });

  it('menu : libellé de l’espace, nombres, entrée de la page courante marquée', () => {
    const html = render('/pfe/enseignant/candidatures');
    // Le <nav> sert de voile sur un écran étroit ; le menu est dans son panneau.
    expect(html).toContain(
      '<nav class="app-nav" id="app-nav" aria-label="Espace enseignant"><div class="app-nav-panel"><p class="role">Espace enseignant</p><a href="/pfe"',
    );
    expect(html).toMatch(/<div class="app-nav-panel">.*<\/a><\/div><\/nav>/);
    expect(html).toContain(
      'Candidatures reçues<span class="count">5<span class="vh"> en attente</span></span>',
    );
    expect(current(html)).toEqual(['/pfe/enseignant/candidatures?statut=pending']);
    // Cible du lien d'évitement : focalisable, le focus y arrive (Safari, lecteurs d'écran).
    expect(html).toContain('<main class="app-main" id="main" tabindex="-1"><p>Contenu</p></main>');
  });

  it('dit aux lecteurs d’écran ce que compte un nombre du menu', () => {
    pathname.current = '/pfe/etudiant/sujets';
    const html = renderToStaticMarkup(
      <Espace
        space="student"
        user={{ personId: 'etu-0083', name: 'Kenza Ouali', roles: ['student'] }}
        menu={menuFor('student', { subjects: 4 })}
        unread={undefined}
      >
        <p>Contenu</p>
      </Espace>,
    );
    expect(html).toContain(
      '<a href="/pfe/etudiant/sujets?places=libres" aria-current="page">Sujets de PFE<span class="count">4<span class="vh"> avec une place libre</span></span></a>',
    );
  });

  it('marque l’entrée d’une sous-page, et l’accueil seulement sur lui-même', () => {
    expect(current(render('/pfe/enseignant/sujets/nouveau'))).toEqual(['/pfe/enseignant/sujets']);
    expect(current(render('/pfe'))).toEqual(['/pfe']);
    expect(current(render('/pfe/avis'))).toEqual([]);
  });

  it('lien « Avis » de l’en-tête marqué sur /pfe/avis, et seulement là', () => {
    expect(render('/pfe/avis')).toMatch(
      /<a class="avis" href="\/pfe\/avis" aria-current="page">Avis<span class="count">3/,
    );
    expect(render('/pfe')).toMatch(/<a class="avis" href="\/pfe\/avis">Avis/);
    expect(render('/pfe/enseignant/candidatures')).not.toContain(
      'class="avis" href="/pfe/avis" aria-current',
    );
  });

  it('compare les chemins sans la requête', () => {
    expect(
      isActive(
        '/pfe/administration/affectations?etat=x',
        '/pfe/administration/affectations',
        '/pfe',
      ),
    ).toBe(true);
    expect(isActive('/pfe/enseignant/sujets', '/pfe/enseignant/sujets-archives', '/pfe')).toBe(
      false,
    );
  });
});
