'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from './cx';
import { keepRefsIn } from './ref';

export interface DataTableColumn<T> {
  /** Identifiant de la colonne (clé de l'objet par défaut). */
  key: string;
  /** En-tête affiché, en français. */
  header: string;
  /** Rendu de la cellule ; par défaut `String(row[key])`. */
  render?: (row: T) => ReactNode;
  /** `right` pour les nombres et montants. */
  align?: 'left' | 'center' | 'right';
  /**
   * Valeur qui ne se coupe pas : cote, identifiant, date, statut court. Seule exception, une fiche
   * de téléphone trop étroite pour elle. Sans cette option, une cote ou un identifiant d'un texte
   * (« PFE-2027-002 · etu-0084 ») reste d'un seul tenant (`keepRefs`).
   */
  nowrap?: boolean;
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
  /**
   * La première colonne nomme chaque ligne (`<th scope="row">`) : tableau « rubrique / détail » ou
   * « libellé / nombre ». À deux colonnes, la rubrique sert seule de libellé sur un téléphone.
   */
  rowHeaders?: boolean;
}

/**
 * Cellule sans valeur : rien à afficher (`false`, `null`, chaîne vide, propriété absente). Sur une
 * fiche du téléphone, elle ne montre pas l'en-tête de sa colonne seul (`is-blank`, N3-4) ; `0` est
 * une valeur.
 */
function isBlank(content: ReactNode): boolean {
  if (content === null || content === undefined || content === '') return true;
  if (typeof content === 'boolean') return true;
  return Array.isArray(content) && content.every(isBlank);
}

/**
 * Le cadre déborde-t-il de sa largeur ? Mesuré par un `ResizeObserver` (qui répond aussi une
 * première fois à l'observation), sur le cadre et sur son tableau ; jamais au rendu serveur.
 */
function useOverflow() {
  const frame = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const element = frame.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() =>
      setOverflows(element.scrollWidth > element.clientWidth + 1),
    );
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    return () => observer.disconnect();
  }, []);
  return [frame, overflows] as const;
}

/**
 * Tableau de l'ancienne application (`table`). Titre masqué : tableau encadré (`table-wrap`) ;
 * titre visible : le titre au-dessus, sans cadre (`table-scroll`).
 * - Trop large pour l'écran (tablette), il défile dans son cadre : une ombre au bord signale la
 *   suite, et le cadre devient une région nommée par le titre, atteignable au clavier (ancienne
 *   application : `Defilant`).
 * - Sur un téléphone, chaque ligne devient une fiche : chaque valeur précédée de l'en-tête de sa
 *   colonne (`data-label`), dans son propre bloc (`cell`) ; une cellule sans valeur (`is-blank` :
 *   aucune action possible, remarque absente) n'y figure pas, plutôt qu'un libellé sans valeur.
 * - Sans ligne (`is-empty`), les en-têtes peuvent passer à la ligne : le tableau tient dans son
 *   cadre et le message ne défile jamais.
 * - Dans une cellule de texte, une cote ou un identifiant ne se coupe jamais (`keepRefs`).
 */
export function DataTable<T>({
  caption,
  hideCaption = false,
  columns,
  rows,
  getRowKey,
  emptyMessage = 'Aucune donnée à afficher.',
  rowHeaders = false,
}: DataTableProps<T>) {
  const [frame, overflows] = useOverflow();
  // « Rubrique / détail » : la rubrique nomme la ligne, le détail n'a pas besoin d'autre libellé.
  const pairs = rowHeaders && columns.length === 2;

  return (
    <div
      ref={frame}
      className={hideCaption ? 'table-wrap' : 'table-scroll'}
      {...(overflows ? { role: 'region', 'aria-label': caption, tabIndex: 0 } : {})}
    >
      <table className={cx('table', pairs && 'pairs', rows.length === 0 && 'is-empty')}>
        <caption className={hideCaption ? 'vh' : undefined}>{caption}</caption>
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
              <td className="table-empty" colSpan={columns.length}>
                {emptyMessage}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={getRowKey(row)}>
                {columns.map((column, index) => {
                  const content = keepRefsIn(
                    column.render
                      ? column.render(row)
                      : String((row as Record<string, unknown>)[column.key] ?? ''),
                  );
                  const nowrap = column.nowrap ? 'nowrap' : undefined;
                  if (rowHeaders && index === 0) {
                    return (
                      <th key={column.key} scope="row" data-align={column.align} className={nowrap}>
                        {content}
                      </th>
                    );
                  }
                  return (
                    <td
                      key={column.key}
                      data-align={column.align}
                      data-label={pairs ? undefined : column.header}
                      className={cx(nowrap, isBlank(content) && 'is-blank') || undefined}
                    >
                      <div className="cell">{content}</div>
                    </td>
                  );
                })}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
