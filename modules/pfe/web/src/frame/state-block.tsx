import type { ReactNode } from 'react';

/** Page d'état (ancienne application : `Vide`, niveau 1) : page introuvable, accès refusé. */
export function StateBlock({
  title,
  children,
  actions,
}: {
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="state-block empty">
      <h1>{title}</h1>
      {children}
      {actions && <div className="row">{actions}</div>}
    </div>
  );
}
