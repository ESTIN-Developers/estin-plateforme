'use client';

import { apiPath } from '../lib/paths';
import { useApi, type List } from '../lib/use-api';
import { LinkButton } from '../ui/link-button';
import { Loaded } from '../ui/page-states';
import styles from '../ui/ui.module.css';
import type { Internship } from './types';

/** Accueil de la scolarité : les déclarations qui attendent sa décision, s'il y en a. */
export function PendingInternships() {
  const internships = useApi<List<Internship>>(apiPath('/internships?status=submitted'));
  return (
    <Loaded resource={internships}>
      {({ items }) =>
        items.length > 0 && (
          <section className={styles.section}>
            <h2>Stages</h2>
            <p>Déclarations de stage en attente de votre décision : {items.length}.</p>
            <LinkButton to="/stages" variant="secondary">
              Examiner les déclarations
            </LinkButton>
          </section>
        )
      }
    </Loaded>
  );
}
