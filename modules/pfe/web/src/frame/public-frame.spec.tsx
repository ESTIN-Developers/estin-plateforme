import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import LoginPage from '../app/connexion/page';
import PfeNotFound, { metadata as pfeNotFoundMetadata } from '../app/pfe/not-found';
import { PublicFrame } from './public-frame';

vi.mock('next/navigation', () => ({ usePathname: () => '/connexion' }));

describe('coquille publique (connexion, accès refusé, page introuvable)', () => {
  it('lien d’évitement vers le contenu, focalisable', () => {
    const html = renderToStaticMarkup(
      <PublicFrame>
        <p>Contenu</p>
      </PublicFrame>,
    );
    expect(html).toContain('<a class="skip" href="#main">Aller au contenu</a>');
    expect(html).toContain('<main id="main" class="app-main" tabindex="-1"><p>Contenu</p></main>');
  });

  it('connexion : logo court et sous-titre en texte sur un téléphone, logo complet ailleurs', async () => {
    const html = renderToStaticMarkup(await LoginPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain(
      '<source media="(max-width: 600px)" srcSet="/logos/pfe-logo-court.svg" width="200" height="63"/>',
    );
    const logo = html.match(/<img [^>]*class="login-logo"[^>]*>/)?.[0] ?? '';
    expect(logo).toContain('src="/logos/pfe-logo.svg"');
    expect(logo).not.toContain('loading="lazy"');
    expect(html).toContain(
      '<p class="login-tagline" aria-hidden="true">Plateforme de gestion des projets de fin d’études</p>',
    );
  });

  it('page introuvable sous /pfe : titre d’onglet explicite', () => {
    expect(pfeNotFoundMetadata).toEqual({ title: 'Page introuvable' });
    expect(renderToStaticMarkup(<PfeNotFound />)).toContain('Cette page n&#x27;existe pas');
  });
});
