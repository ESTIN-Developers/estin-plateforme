import type { ReactNode } from 'react';

export interface DataTableColumn<T> {
  /** Identifiant de la colonne (clé de l'objet par défaut). */
  key: string;
  /** En-tête affiché, en français. */
  header: string;
  /** Rendu de la cellule ; par défaut `String(row[key])`. */
  render?: (row: T) => ReactNode;
  /** `right` pour les nombres et montants. */
  align?: 'left' | 'center' | 'right';
}

export interface DataTableProps<T> {
  /** Titre du tableau, annoncé par les lecteurs d'écran. Obligatoire. */
  caption: string;
  /** Masque visuellement le titre (il reste lu par les lecteurs d'écran). */
  hideCaption?: boolean;
  columns: DataTableColumn<T>[];
  rows: T[];
  /** Clé unique d'une ligne (identifiant de la ressource). */
  getRowKey: (row: T) => string;
  emptyMessage?: string;
}

export function DataTable<T>({
  caption,
  hideCaption = false,
  columns,
  rows,
  getRowKey,
  emptyMessage = 'Aucune donnée à afficher.',
}: DataTableProps<T>) {
  return (
    <div className="ds-table-wrapper">
      <table className="ds-table">
        <caption className={hideCaption ? 'ds-visually-hidden' : undefined}>{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col" data-align={column.align}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td className="ds-table__empty" colSpan={columns.length}>
                {emptyMessage}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={getRowKey(row)}>
                {columns.map((column) => (
                  <td key={column.key} data-align={column.align}>
                    {column.render
                      ? column.render(row)
                      : String((row as Record<string, unknown>)[column.key] ?? '')}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
