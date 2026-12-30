import type { ReactNode } from 'react';
import { Alert, Button, DataTable, type DataTableColumn } from '@estin/shell-ui';
import type { Loaded } from '../hooks';
import { fill, m } from '../i18n';
import type { Pagination as PageInfo } from '../types';
import css from './ui.module.css';

export interface Column<T> extends DataTableColumn<T> {
  render: (row: T) => ReactNode;
  /** `title` : titre de la carte sur mobile ; `actions` : bas de carte ; sinon une ligne libellée. */
  card?: 'title' | 'actions' | 'hidden';
}

/**
 * Tableau du design system sur ordinateur, liste de cartes sous 768 px (E14). Une seule des deux vues
 * est affichée, et lue par les lecteurs d'écran, à la fois.
 */
export function ResponsiveTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  empty,
}: {
  caption: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  empty: ReactNode;
}) {
  if (rows.length === 0) return <div className={css.panel}>{empty}</div>;
  const title = columns.find((column) => column.card === 'title');
  const actions = columns.find((column) => column.card === 'actions');
  const facts = columns.filter((column) => !column.card);
  return (
    <>
      <div className={css.table}>
        <DataTable caption={caption} hideCaption columns={columns} rows={rows} getRowKey={rowKey} />
      </div>
      <ul className={css.cards} aria-label={caption}>
        {rows.map((row) => (
          <li key={rowKey(row)} className={css.card}>
            {title && <p className={css.cardTitle}>{title.render(row)}</p>}
            <dl className={css.facts}>
              {facts.map((column) => (
                <FactPair key={column.key} label={column.header}>
                  {column.render(row)}
                </FactPair>
              ))}
            </dl>
            {actions && <div className={css.cardActions}>{actions.render(row)}</div>}
          </li>
        ))}
      </ul>
    </>
  );
}

export function FactPair({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

export function Facts({ items }: { items: [label: string, value: ReactNode][] }) {
  return (
    <dl className={css.facts}>
      {items.map(([label, value]) => (
        <FactPair key={label} label={label}>
          {value}
        </FactPair>
      ))}
    </dl>
  );
}

export function Pagination({
  page,
  label,
  onChange,
}: {
  page: PageInfo;
  /** Nomme la liste quand l'écran en montre plusieurs (lecteurs d'écran). */
  label?: string;
  onChange: (page: number) => void;
}) {
  const last = Math.max(1, page.totalPages);
  return (
    <nav
      className={css.pagination}
      aria-label={label ? `${m.common.pagination} : ${label}` : m.common.pagination}
    >
      <span role="status">
        {fill(page.totalItems > 1 ? m.common.results : m.common.result, { count: page.totalItems })}
      </span>
      {last > 1 && (
        <>
          <Button
            size="sm"
            variant="secondary"
            disabled={page.page <= 1}
            onClick={() => onChange(page.page - 1)}
          >
            {m.common.previous}
          </Button>
          <span>{fill(m.common.pageOf, { page: page.page, last })}</span>
          <Button
            size="sm"
            variant="secondary"
            disabled={page.page >= last}
            onClick={() => onChange(page.page + 1)}
          >
            {m.common.next}
          </Button>
        </>
      )}
    </nav>
  );
}

/** Attente, erreur avec reprise, puis le contenu chargé. */
export function Await<T>({
  of,
  reload,
  children,
}: {
  of: Loaded<T>;
  reload?: () => void;
  children: (data: T) => ReactNode;
}) {
  if (of.status === 'loading') return <p role="status">{m.common.loading}</p>;
  if (of.status === 'error') {
    return (
      <Alert tone="error">
        <p>{of.message}</p>
        {reload && (
          <Button size="sm" variant="secondary" onClick={reload}>
            {m.common.retry}
          </Button>
        )}
      </Alert>
    );
  }
  return children(of.data);
}
