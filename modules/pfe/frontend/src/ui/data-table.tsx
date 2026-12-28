import type { ReactNode } from 'react';
import {
  DataTable as ShellDataTable,
  type DataTableColumn as ShellColumn,
  type DataTableProps as ShellDataTableProps,
} from '@estin/shell-ui';
import { keepRefsIn } from './ref';

export interface DataTableColumn<T> extends ShellColumn<T> {
  /** Valeur qui ne se coupe pas : cote, identifiant, date, statut court. */
  nowrap?: boolean;
}

export interface DataTableProps<T> extends Omit<ShellDataTableProps<T>, 'columns'> {
  columns: DataTableColumn<T>[];
  /**
   * La première colonne nomme chaque ligne (« rubrique / détail ») : en gras, le tableau de la coque
   * n'ayant pas d'en-tête de ligne (`<th scope="row">`).
   */
  rowHeaders?: boolean;
}

/** `DataTable` de la coque ; dans une cellule, une cote ou un identifiant ne se coupe jamais. */
export function DataTable<T>({ columns, rowHeaders = false, ...rest }: DataTableProps<T>) {
  return (
    <ShellDataTable<T>
      {...rest}
      columns={columns.map(({ nowrap, render, ...column }, index) => ({
        ...column,
        render: (row) => {
          const value: ReactNode = render
            ? render(row)
            : String((row as Record<string, unknown>)[column.key] ?? '');
          const content = nowrap ? (
            <span style={{ whiteSpace: 'nowrap' }}>{keepRefsIn(value)}</span>
          ) : (
            keepRefsIn(value)
          );
          return rowHeaders && index === 0 ? <strong>{content}</strong> : content;
        },
      }))}
    />
  );
}
