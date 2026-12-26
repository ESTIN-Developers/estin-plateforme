import type { ReactNode } from 'react';
import { DataTable, keepRefs } from '../ui';
import type { Check } from '../api';
import { labelOf } from '../format';

/**
 * Résultat de contrôles de l'API (`Check[]`) : contrôle, résultat, message en français. `extra`
 * ajoute sous le message les précisions d'un contrôle (sujets en cause…).
 */
export function ChecksTable({
  caption,
  hideCaption,
  checks,
  labels,
  failLabel = 'À régler',
  extra,
}: {
  caption: string;
  /** Titre masqué (lu par les lecteurs d'écran) : la section qui contient le tableau le porte. */
  hideCaption?: boolean;
  checks: Check[];
  labels: Record<string, string>;
  failLabel?: string;
  extra?: (check: Check) => ReactNode;
}) {
  return (
    <DataTable<Check & { index: number }>
      caption={caption}
      hideCaption={hideCaption}
      columns={[
        { key: 'code', header: 'Contrôle', render: (row) => labelOf(labels, row.code) },
        {
          key: 'ok',
          header: 'Résultat',
          nowrap: true,
          render: (row) => (row.ok ? 'Conforme' : failLabel),
        },
        {
          key: 'message',
          header: 'Détail',
          render: (row) => (
            <>
              {keepRefs(row.message)}
              {extra?.(row)}
            </>
          ),
        },
      ]}
      // Un contrôle peut revenir plusieurs fois (une entrée par problème) : la position sert de clé.
      rows={checks.map((check, index) => ({ ...check, index }))}
      getRowKey={(row) => `${row.code}-${row.index}`}
      emptyMessage="Aucun contrôle à afficher."
    />
  );
}
