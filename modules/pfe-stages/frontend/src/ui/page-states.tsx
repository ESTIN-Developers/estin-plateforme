import type { ReactNode } from 'react';
import { Alert, Button, type ApiClientError } from '@estin/shell-ui';
import { pagePath } from '../lib/paths';
import type { Resource } from '../lib/use-api';
import styles from './ui.module.css';

const backHome = <a href={pagePath('')}>Retour à l’accueil du module</a>;

/** Ce que la personne peut faire ; « Réessayer » seulement quand une nouvelle demande peut aboutir. */
function wayOut(status: number, onRetry: () => void) {
  if (status === 401) return <a href="/connexion">Se reconnecter</a>;
  if (status === 403 || status === 404) return backHome;
  return (
    <Button variant="secondary" size="sm" onClick={onRetry}>
      Réessayer
    </Button>
  );
}

export function LoadError({ error, onRetry }: { error: ApiClientError; onRetry: () => void }) {
  return (
    <Alert tone="error">
      <p>{error.message}</p>
      {wayOut(error.status, onRetry)}
    </Alert>
  );
}

/** Affiche une ressource : chargement, échec, puis contenu (gardé pendant un rechargement). */
export function Loaded<T>({
  resource,
  children,
}: {
  resource: Resource<T>;
  children: (data: T) => ReactNode;
}) {
  const { data, error, reload } = resource;
  if (data === undefined) {
    return error ? (
      <LoadError error={error} onRetry={reload} />
    ) : (
      <p role="status" className={styles.loading}>
        Chargement…
      </p>
    );
  }
  return (
    <>
      {error && <LoadError error={error} onRetry={reload} />}
      {children(data)}
    </>
  );
}

export function Forbidden() {
  return (
    <Alert tone="warning" title="Accès réservé">
      <p>Votre rôle ne donne pas accès à cette page.</p>
      {backHome}
    </Alert>
  );
}
