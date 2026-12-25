'use client';

import { apiPath } from '../lib/paths';
import { useApi, type List } from '../lib/use-api';
import { LinkButton } from '../ui/link-button';
import { LoadError } from '../ui/page-states';
import styles from '../ui/ui.module.css';
import type { Application } from './types';

/** Accueil de l'enseignant : affiché seulement quand des candidatures l'attendent. */
export function PendingApplicationsTask() {
  const pending = useApi<List<Application>>(apiPath('/applications?status=pending'));
  if (pending.error) return <LoadError error={pending.error} onRetry={pending.reload} />;
  const count = pending.data?.items.length;
  if (!count) return null;
  return (
    <section className={styles.section}>
      <h2>Candidatures à examiner</h2>
      <p>
        {count === 1
          ? '1 candidature attend votre décision.'
          : `${count} candidatures attendent votre décision.`}
      </p>
      <LinkButton to="/candidatures" variant="secondary">
        Examiner les candidatures
      </LinkButton>
    </section>
  );
}
