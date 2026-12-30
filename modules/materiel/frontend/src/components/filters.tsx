import { useId, useState, type ReactNode } from 'react';
import { Button } from '@estin/shell-ui';
import { m } from '../i18n';
import { css } from '../ui';

/** Filtres d'une liste : repliés derrière un bouton sur mobile (E14), toujours visibles sinon. */
export function Filters({ children, onReset }: { children: ReactNode; onReset: () => void }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <Button
        variant="secondary"
        className={css.filtersToggle}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {m.common.filters}
      </Button>
      <div id={id} className={open ? undefined : css.filtersClosed}>
        <div className={css.filters}>{children}</div>
        <Button size="sm" variant="ghost" onClick={onReset}>
          {m.common.reset}
        </Button>
      </div>
    </>
  );
}
