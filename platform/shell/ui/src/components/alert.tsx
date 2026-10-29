import type { ReactNode } from 'react';

export interface AlertProps {
  tone?: 'info' | 'success' | 'warning' | 'error';
  title?: string;
  children: ReactNode;
}

/** Message contextuel. `error` et `warning` sont annoncés immédiatement aux lecteurs d'écran. */
export function Alert({ tone = 'info', title, children }: AlertProps) {
  const urgent = tone === 'error' || tone === 'warning';
  return (
    <div className={`ds-alert ds-alert--${tone}`} role={urgent ? 'alert' : 'status'}>
      {title && <p className="ds-alert__title">{title}</p>}
      <div>{children}</div>
    </div>
  );
}
