import { renderToStaticMarkup } from 'react-dom/server';
import { matchModulePage } from '@estin/shell-ui';
import { describe, expect, it } from 'vitest';
import { pfeStagesModule } from './index';
import { HomePage } from './pages/home-page';

describe('module pfe-stages (frontend)', () => {
  it('se déclare sous /pfe-stages avec une page d’accueil', () => {
    expect(pfeStagesModule.id).toBe('pfe-stages');
    expect(matchModulePage(pfeStagesModule, [])?.page.component).toBe(HomePage);
  });

  it('affiche le titre du module au premier rendu', () => {
    const html = renderToStaticMarkup(<HomePage />);
    expect(html).toContain('<h1 class="ds-page-header__title">PFE et stages</h1>');
    expect(html).toContain('Connexion à l&#x27;API du module…');
  });
});
