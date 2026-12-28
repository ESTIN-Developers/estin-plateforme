'use client';

import { Alert, Button, PageHeader, type ModulePageProps } from '@estin/shell-ui';
import { apiPath, pagePath } from '../lib/paths';
import type { Session } from '../lib/session';
import { useApi } from '../lib/use-api';
import { useNames } from '../lib/use-names';
import { LinkButton } from '../ui/link-button';
import { Loaded } from '../ui/page-states';
import { Screen } from '../ui/screen';
import styles from '../ui/ui.module.css';
import { Agreement } from './agreement';
import css from './internships.module.css';
import type { Internship } from './types';

function Printable({ session, internship }: { session: Session; internship: Internship }) {
  const name = useNames(session, [internship.studentId, internship.supervisorId]);
  // `useNames` rend l'identifiant faute de nom : la convention garde alors une ligne vide.
  const known = (id: string) => {
    const found = name(id);
    return found === id ? undefined : found;
  };
  return (
    <>
      <div className={css.screenOnly}>
        <div className={styles.actions}>
          <Button onClick={() => window.print()}>Imprimer</Button>
          <LinkButton to={`/stages/${internship.id}`} variant="ghost">
            Retour à la déclaration
          </LinkButton>
        </div>
      </div>
      <Agreement
        internship={internship}
        student={known(internship.studentId)}
        supervisor={known(internship.supervisorId)}
      />
    </>
  );
}

function AgreementLoader({ session, id }: { session: Session; id: string }) {
  const internship = useApi<Internship>(apiPath(`/internships/${encodeURIComponent(id)}`));
  return (
    <Loaded resource={internship}>
      {(data) =>
        data.status === 'approved' ? (
          <Printable session={session} internship={data} />
        ) : (
          <>
            <PageHeader title="Convention de stage" />
            <Alert>
              <p>La convention s’imprime une fois la déclaration validée par la scolarité.</p>
              <a href={pagePath(`/stages/${data.id}`)}>Voir la déclaration</a>
            </Alert>
          </>
        )
      }
    </Loaded>
  );
}

export function AgreementPage({ params }: ModulePageProps) {
  return (
    <Screen section="/stages">
      {(session) => <AgreementLoader session={session} id={params['id'] ?? ''} />}
    </Screen>
  );
}
