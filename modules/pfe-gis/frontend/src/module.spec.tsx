import { renderToStaticMarkup } from 'react-dom/server';
import { matchModulePage } from '@estin/shell-ui';
import { describe, expect, it } from 'vitest';
import { pfeGisModule } from './index';
import { APP_URL, HomePage, SIGN_IN_URL } from './pages/home-page';

describe('module pfe-gis (frontend)', () => {
  it('se déclare sous /pfe-gis avec une page d’accueil', () => {
    expect(pfeGisModule.id).toBe('pfe-gis');
    expect(matchModulePage(pfeGisModule, [])?.page.component).toBe(HomePage);
  });

  it('ouvre l’application par la connexion de la plateforme', () => {
    const html = renderToStaticMarkup(<HomePage />);
    expect(html).toContain('<h1 class="ds-page-header__title">PFE (équipe GIS)</h1>');
    expect(SIGN_IN_URL).toBe(`${APP_URL}/sign-in/platform`);
    expect(html).toMatch(new RegExp(`<iframe[^>]*src="${SIGN_IN_URL}"`));
    expect(html).toMatch(new RegExp(`<a href="${SIGN_IN_URL}" target="_blank"`));
  });

  it('n’utilise qu’une adresse HTTPS', () => {
    expect(new URL(APP_URL).protocol).toBe('https:');
  });
});
