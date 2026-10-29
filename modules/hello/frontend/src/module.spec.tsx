import { renderToStaticMarkup } from 'react-dom/server';
import { matchModulePage } from '@estin/shell-ui';
import { describe, expect, it } from 'vitest';
import { helloModule } from './index';
import { HomePage } from './pages/home-page';

describe('module hello (frontend)', () => {
  it('se déclare sous /hello avec une page d’accueil', () => {
    expect(helloModule.id).toBe('hello');
    expect(matchModulePage(helloModule, [])?.page.component).toBe(HomePage);
  });

  it('affiche le titre du module au premier rendu', () => {
    const html = renderToStaticMarkup(<HomePage />);
    expect(html).toContain('<h1 class="ds-page-header__title">Hello module</h1>');
    expect(html).toContain('Connexion à l&#x27;API du module…');
  });
});
