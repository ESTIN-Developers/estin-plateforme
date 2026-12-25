'use client';

import { DataTable, PageHeader } from '@estin/shell-ui';
import type { Assignment } from '../assignments/types';
import { apiPath } from '../lib/paths';
import { useApi, type List } from '../lib/use-api';
import { LinkButton } from '../ui/link-button';
import { Loaded } from '../ui/page-states';
import styles from '../ui/ui.module.css';
import { declaredColumn, organizationColumn, periodColumn, statusColumn } from './columns';
import { declarationState } from './model';
import { NoDeclaration } from './no-declaration';
import type { Internship } from './types';

export function StudentInternships() {
  const assignments = useApi<List<Assignment>>(apiPath('/assignments'));
  const internships = useApi<List<Internship>>(apiPath('/internships'));
  return (
    <>
      <PageHeader
        title="Mon stage PFE"
        description="L’organisme d’accueil de votre projet de fin d’études, son co-encadrant et la période du stage."
      />
      <Loaded resource={assignments}>
        {(assigned) => (
          <Loaded resource={internships}>
            {({ items }) => {
              const { assignment, open } = declarationState(assigned.items, items);
              return (
                <>
                  {assignment && !open ? (
                    <div className={styles.actions}>
                      <LinkButton to="/stages/nouveau">Déclarer mon stage</LinkButton>
                    </div>
                  ) : (
                    <NoDeclaration open={open} />
                  )}
                  <DataTable
                    caption="Mes déclarations de stage"
                    rows={items}
                    getRowKey={(internship) => internship.id}
                    emptyMessage="Vous n’avez déclaré aucun stage."
                    columns={[organizationColumn, periodColumn, statusColumn, declaredColumn]}
                  />
                </>
              );
            }}
          </Loaded>
        )}
      </Loaded>
    </>
  );
}
