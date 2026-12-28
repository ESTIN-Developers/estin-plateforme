import type { CSSProperties } from 'react';

/*
 * Mises en page que la coque n'offre pas en composant, écrites avec ses jetons (`--ds-*`) : le
 * module n'a pas de feuille de style.
 */

/** Boutons ou liens côte à côte, qui passent à la ligne. */
export const ROW: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 'var(--ds-space-2)',
  margin: '0 0 var(--ds-space-4)',
};

/** Formulaire de décision ouvert dans la page. */
export const PANEL: CSSProperties = {
  padding: 'var(--ds-space-4)',
  margin: 'var(--ds-space-4) 0',
  background: 'var(--ds-color-surface)',
  border: '1px solid var(--ds-color-border)',
  borderRadius: 'var(--ds-radius)',
};
