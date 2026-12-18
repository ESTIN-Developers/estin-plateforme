import type { ReactNode } from 'react';
import { keepRefs } from './ref';

export interface PageHeaderProps {
  /** Titre de la page (un seul `h1` par page). */
  title: string;
  description?: string;
  /** Boutons d'action de la page, à droite du titre. */
  actions?: ReactNode;
}

/**
 * En-tête de page de l'ancienne application : titre, chapeau (`lead`), actions. Une cote du titre ou
 * du chapeau (« Cote PFE-2027-014 ») ne se coupe pas (`keepRefs`).
 */
export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <div className="page-head">
      <div>
        <h1 className="page-title">{keepRefs(title)}</h1>
        {description && <p className="lead">{keepRefs(description)}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </div>
  );
}
