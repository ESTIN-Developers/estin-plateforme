'use client';

import { Alert, PageHeader } from '@estin/shell-ui';
import type { Assignment } from '../assignments/types';
import { apiPath } from '../lib/paths';
import { isStudent, type Session } from '../lib/session';
import { useApi, type List } from '../lib/use-api';
import { useNames } from '../lib/use-names';
import { Loaded } from '../ui/page-states';
import { Screen } from '../ui/screen';
import styles from '../ui/ui.module.css';
import { InternshipForm } from './internship-form';
import { declarationState } from './model';
import { NoDeclaration } from './no-declaration';
import type { Internship } from './types';

/** Ce que la déclaration reprend du PFE, sans saisie. */
function FromAssignment({ session, assignment }: { session: Session; assignment: Assignment }) {
  const name = useNames(session, [assignment.supervisorId]);
  return (
    <dl className={styles.details}>
      <dt>Sujet du PFE</dt>
      <dd>{assignment.subjectTitle}</dd>
      <dt>Encadrant académique</dt>
      <dd>{name(assignment.supervisorId)}</dd>
    </dl>
  );
}

function Declaration({ session }: { session: Session }) {
  const assignments = useApi<List<Assignment>>(apiPath('/assignments'));
  const internships = useApi<List<Internship>>(apiPath('/internships'));
  return (
    <Loaded resource={assignments}>
      {(assigned) => (
        <Loaded resource={internships}>
          {({ items }) => {
            const { assignment, open } = declarationState(assigned.items, items);
            if (!assignment || open) return <NoDeclaration open={open} />;
            return (
              <>
                <Alert>
                  À l’ESTIN, le PFE se déroule en stage dans un organisme d’accueil, sous une
                  convention tripartite (l’ESTIN, l’organisme et vous) et un double encadrement :
                  votre encadrant académique et un co-encadrant désigné par l’organisme. La
                  scolarité valide votre déclaration, puis la convention est imprimée et signée en
                  trois exemplaires originaux.
                </Alert>
                <FromAssignment session={session} assignment={assignment} />
                <InternshipForm />
              </>
            );
          }}
        </Loaded>
      )}
    </Loaded>
  );
}

export function NewInternshipPage() {
  return (
    <Screen section="/stages" allow={isStudent}>
      {(session) => (
        <>
          <PageHeader title="Déclarer mon stage" />
          <Declaration session={session} />
        </>
      )}
    </Screen>
  );
}
