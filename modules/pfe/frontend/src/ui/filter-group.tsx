import type { ReactNode } from 'react';
import { cx } from './cx';

export interface FilterOption<V extends string> {
  value: V;
  label: ReactNode;
}

export interface FilterGroupProps<V extends string> {
  /** Nom du groupe, annoncé par les lecteurs d'écran (« Statut des candidatures »). */
  label: string;
  options: FilterOption<V>[];
  /** Choix courant : son bouton est enfoncé (`aria-pressed="true"`). */
  value: V;
  onChange: (value: V) => void;
  /**
   * `filters` (par défaut) : filtres d'une liste, espacés, le choix courant en gras. `tabs` :
   * onglets de l'ancienne application (`tabs-list`), le choix courant ouvert sur la liste.
   */
  look?: 'filters' | 'tabs';
}

/**
 * Filtres ou onglets d'une liste (ancienne application : `Filtres`, `Onglets`) : un groupe nommé de
 * boutons à bascule, un seul enfoncé. Chaque bouton fait au moins 32 px de haut, à 8 px de ses
 * voisins, et le groupe se sépare de ce qui le suit.
 */
export function FilterGroup<V extends string>({
  label,
  options,
  value,
  onChange,
  look = 'filters',
}: FilterGroupProps<V>) {
  return (
    <div role="group" aria-label={label} className={cx('filters', look === 'tabs' && 'tabs')}>
      {options.map((option) => (
        <button
          key={option.value || '(tous)'}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
