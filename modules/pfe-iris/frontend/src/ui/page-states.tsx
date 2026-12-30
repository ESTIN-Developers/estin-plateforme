import type { ReactNode } from 'react';
import { Alert } from '@estin/shell-ui';
import styles from './ui.module.css';

export function LoadingState({ message = 'Chargement en cours…' }: { message?: string }) {
  return (
    <div className={styles['stateBox']} role="status" aria-live="polite">
      <p>{message}</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className={styles['stateBox']}>
      <p className={styles['stateTitle']}>{title}</p>
      {description && <p>{description}</p>}
      {action && <div style={{ marginTop: 'var(--ds-space-4)' }}>{action}</div>}
    </div>
  );
}

export function ErrorState({
  message,
  title = 'Une erreur est survenue',
}: {
  message: string;
  title?: string;
}) {
  return (
    <Alert tone="error" title={title}>
      {message}
    </Alert>
  );
}

export function ForbiddenState({
  message = "Vous n'avez pas les droits nécessaires pour accéder à cette page.",
}: {
  message?: string;
}) {
  return (
    <Alert tone="warning" title="Accès refusé">
      {message}
    </Alert>
  );
}
