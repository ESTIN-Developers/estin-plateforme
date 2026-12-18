import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { NavToggle } from './nav-toggle';

// Même structure que la coque : le <nav> (voile d'un écran étroit) contient le panneau du menu.
function setup() {
  const outside = vi.fn();
  const avis = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
  render(
    <>
      <header>
        <a href="#avis" onClick={avis}>
          Avis
        </a>
        <NavToggle controls="menu-espace" />
      </header>
      <nav id="menu-espace" aria-label="Espace étudiant">
        <div className="app-nav-panel">
          <p className="role">Espace étudiant</p>
          <a href="#accueil">Accueil</a>
          <a href="#sujets">Sujets de PFE</a>
        </div>
      </nav>
      <main>
        <button type="button" onClick={outside}>
          Candidater
        </button>
      </main>
    </>,
  );
  const toggle = screen.getByRole('button', { name: 'Menu' });
  const nav = document.getElementById('menu-espace') as HTMLElement;
  const panel = nav.firstElementChild as HTMLElement;
  return {
    toggle,
    nav,
    panel,
    outside,
    avis,
    action: screen.getByRole('button', { name: 'Candidater' }),
  };
}

const isOpen = (toggle: HTMLElement, nav: HTMLElement) => {
  const expanded = toggle.getAttribute('aria-expanded') === 'true';
  // L'état annoncé et l'affichage du menu vont toujours ensemble.
  expect(nav.hasAttribute('data-open')).toBe(expanded);
  return expanded;
};

describe('NavToggle (menu d’un écran étroit)', () => {
  it('bouton « Menu » fermé au départ, lié au menu qu’il commande', () => {
    const { toggle, nav } = setup();
    expect(toggle.getAttribute('type')).toBe('button');
    expect(toggle.getAttribute('aria-controls')).toBe('menu-espace');
    expect(isOpen(toggle, nav)).toBe(false);
  });

  it('ouvre puis ferme le menu à chaque clic', () => {
    const { toggle, nav } = setup();
    fireEvent.click(toggle);
    expect(isOpen(toggle, nav)).toBe(true);
    fireEvent.click(toggle);
    expect(isOpen(toggle, nav)).toBe(false);
  });

  it('Échap ferme le menu et rend le focus au bouton', () => {
    const { toggle, nav } = setup();
    fireEvent.click(toggle);
    const link = screen.getByRole('link', { name: 'Sujets de PFE' });
    act(() => link.focus());
    fireEvent.keyDown(link, { key: 'Escape' });
    expect(isOpen(toggle, nav)).toBe(false);
    expect(document.activeElement).toBe(toggle);
  });

  it('un toucher sur le voile (le <nav> lui-même, hors du panneau) ferme le menu', () => {
    const { toggle, nav } = setup();
    fireEvent.click(toggle);
    fireEvent.click(nav);
    expect(isOpen(toggle, nav)).toBe(false);
  });

  it('un clic dans le panneau le laisse ouvert', () => {
    const { toggle, nav, panel } = setup();
    fireEvent.click(toggle);
    fireEvent.click(panel);
    fireEvent.click(screen.getByText('Espace étudiant'));
    expect(isOpen(toggle, nav)).toBe(true);
  });

  it('un clic sur une commande hors du menu (en-tête) ferme le menu et garde son effet', () => {
    const { toggle, nav, avis } = setup();
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('link', { name: 'Avis' }));
    expect(isOpen(toggle, nav)).toBe(false);
    expect(avis).toHaveBeenCalledTimes(1);
  });

  it('pointeur réel (focus puis clic) hors du menu : menu fermé, rien ne le rouvre — sur un écran étroit, le voile couvre la page et seul l’en-tête reste atteignable', () => {
    const { toggle, nav, avis } = setup();
    fireEvent.click(toggle);
    const link = screen.getByRole('link', { name: 'Avis' });
    // Ordre d'un vrai pointeur : l'appui donne le focus (focusin) avant le clic.
    act(() => link.focus());
    expect(isOpen(toggle, nav)).toBe(false);
    fireEvent.click(link);
    expect(isOpen(toggle, nav)).toBe(false);
    expect(avis).toHaveBeenCalledTimes(1);
  });

  it('le focus qui quitte le menu le ferme ; le focus dans le menu le garde ouvert', () => {
    const { toggle, nav, action } = setup();
    fireEvent.click(toggle);
    act(() => screen.getByRole('link', { name: 'Accueil' }).focus());
    expect(isOpen(toggle, nav)).toBe(true);
    act(() => action.focus());
    expect(isOpen(toggle, nav)).toBe(false);
  });

  it('Échap sans menu ouvert ne déplace pas le focus', () => {
    const { toggle, action } = setup();
    act(() => action.focus());
    fireEvent.keyDown(action, { key: 'Escape' });
    expect(document.activeElement).toBe(action);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });
});
