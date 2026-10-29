import { renderToStaticMarkup } from 'react-dom/server';
import { matchModulePage } from '@estin/shell-ui';
import { describe, expect, it } from 'vitest';
import { __moduleCamel__Module } from './index';
import { HomePage } from './pages/home-page';

describe('module __module__ (frontend)', () => {
  it('se déclare sous /__module__ avec une page d’accueil', () => {
    expect(__moduleCamel__Module.id).toBe('__module__');
    expect(matchModulePage(__moduleCamel__Module, [])?.page.component).toBe(HomePage);
  });

  it('affiche le titre du module au premier rendu', () => {
    const html = renderToStaticMarkup(<HomePage />);
    expect(html).toContain('<h1 class="ds-page-header__title">__MODULE_LABEL__</h1>');
    expect(html).toContain('Connexion à l&#x27;API du module…');
  });
});
