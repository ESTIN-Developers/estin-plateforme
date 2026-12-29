import { renderToStaticMarkup } from 'react-dom/server';
import { matchModulePage } from '@estin/shell-ui';
import { describe, expect, it } from 'vitest';
import { pfeIrisModule } from './index';
import { HomePage } from './pages/home-page';

describe('module pfe-iris (frontend)', () => {
  it('se déclare sous /pfe-iris avec une page d’accueil', () => {
    expect(pfeIrisModule.id).toBe('pfe-iris');
    expect(matchModulePage(pfeIrisModule, [])?.page.component).toBe(HomePage);
  });

  it('affiche le titre du module au premier rendu', () => {
    const html = renderToStaticMarkup(<HomePage />);
    expect(html).toContain('<h1 class="ds-page-header__title">PFE IRIS</h1>');
    expect(html).toContain('Connexion à l&#x27;API du module…');
  });
});
