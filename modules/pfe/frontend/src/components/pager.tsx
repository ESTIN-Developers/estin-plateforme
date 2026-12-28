import { Button } from '../ui';
import type { Pagination } from '../api';
import { formatNumber, plural } from '../format';

export interface PagerProps {
  pagination: Pagination;
  /** Nom de la navigation, annoncé par les lecteurs d'écran (« Pages des avis »). */
  label: string;
  /** Mot compté, au singulier et au pluriel (« avis », « sujet »/« sujets »). */
  noun: [singular: string, plural: string];
  onPageChange: (page: number) => void;
}

/** Pagination `{ page, totalPages }` des listes de l'API : page précédente et suivante. */
export function Pager({ pagination, label, noun, onPageChange }: PagerProps) {
  const { page, totalPages, totalItems } = pagination;
  if (totalPages <= 1) return null;
  return (
    <nav aria-label={label}>
      <p>
        Page {formatNumber(page)} sur {formatNumber(totalPages)} · {plural(totalItems, ...noun)}
      </p>
      <Button
        variant="secondary"
        size="sm"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        Page précédente
      </Button>{' '}
      <Button
        variant="secondary"
        size="sm"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        Page suivante
      </Button>
    </nav>
  );
}
