import type { ReactNode } from 'react';
import { Button } from './button';
import { ROW } from './layout';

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
}

/** Filtres d'une liste : un groupe nommé de boutons de la coque à bascule, un seul enfoncé. */
export function FilterGroup<V extends string>({
  label,
  options,
  value,
  onChange,
}: FilterGroupProps<V>) {
  return (
    <div role="group" aria-label={label} style={ROW}>
      {options.map((option) => (
        <Button
          key={option.value || '(tous)'}
          size="sm"
          variant={option.value === value ? 'primary' : 'secondary'}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </Button>
      ))}
    </div>
  );
}
