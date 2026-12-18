'use client';

import { useEffect, useRef, useState } from 'react';

/** Attribut posé sur le menu ouvert ; `sceau.css` ne l'affiche qu'à travers lui sur un écran étroit. */
export const NAV_OPEN_ATTRIBUTE = 'data-open';

/**
 * Bouton « Menu » de l'en-tête d'un écran étroit (téléphone, tablette, page zoomée) : il ouvre et
 * ferme le menu de l'espace (`controls` : id de son `<nav>`), affiché alors en panneau sous
 * l'en-tête. Disclosure (`aria-expanded`, `aria-controls`), comme le menu du compte :
 * - Échap le ferme et rend le focus au bouton ;
 * - sur un écran étroit, le `<nav>` ouvert devient un voile qui couvre la page sous l'en-tête, et
 *   le menu est dans son panneau (premier enfant, `app-nav-panel`) : un toucher sur le voile (le
 *   `<nav>` lui-même) ferme seulement le menu, la page dessous n'est jamais atteinte ; un clic dans
 *   le panneau le laisse ouvert ;
 * - un clic sur une commande hors du menu (l'en-tête : « Avis », compte) ferme le menu et garde
 *   son effet ;
 * - le focus qui sort du menu et du bouton le ferme, pour que le panneau ne cache jamais
 *   l'élément qui a le focus.
 * Sur un grand écran, le bouton est caché et le menu reste à gauche, toujours visible. Sur un
 * téléphone, il ne montre que son icône ; « Menu » reste son nom pour les lecteurs d'écran.
 */
export function NavToggle({ controls }: { controls: string }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    document.getElementById(controls)?.toggleAttribute(NAV_OPEN_ATTRIBUTE, open);
    if (!open) return;

    const inside = (target: EventTarget | null) => {
      const nav = document.getElementById(controls);
      return (
        target instanceof Node &&
        (button.current?.contains(target) === true || nav?.contains(target) === true)
      );
    };
    const click = (event: MouseEvent) => {
      // Voile (le <nav> lui-même, hors du panneau) ou commande hors du menu : il se ferme.
      if (event.target === document.getElementById(controls) || !inside(event.target)) {
        setOpen(false);
      }
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    const focus = (event: FocusEvent) => {
      if (!inside(event.target)) setOpen(false);
    };
    document.addEventListener('click', click);
    document.addEventListener('keydown', key);
    document.addEventListener('focusin', focus);
    return () => {
      document.removeEventListener('click', click);
      document.removeEventListener('keydown', key);
      document.removeEventListener('focusin', focus);
    };
  }, [controls, open]);

  return (
    <button
      ref={button}
      type="button"
      className="nav-toggle"
      aria-expanded={open}
      aria-controls={controls}
      onClick={() => setOpen((value) => !value)}
    >
      <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
        {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
      </svg>
      <span className="nav-toggle-label">Menu</span>
    </button>
  );
}
