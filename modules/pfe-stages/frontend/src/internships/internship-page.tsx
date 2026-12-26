'use client';

import { Alert, PageHeader, type ModulePageProps } from '@estin/shell-ui';
import { apiPath, pagePath } from '../lib/paths';
import type { Session } from '../lib/session';
import { useApi } from '../lib/use-api';
import { useNames } from '../lib/use-names';
import { Loaded } from '../ui/page-states';
import { Screen } from '../ui/screen';
import styles from '../ui/ui.module.css';
import { useNotice } from '../ui/use-notice';
import { InternshipActions } from './internship-actions';
import { InternshipDetails } from './internship-details';
import { InternshipStatusBadge } from './status-badge';
import type { Internship } from './types';

function Detail({
  session,
  internship,
  reload,
}: {
  session: Session;
  internship: Internship;
  reload: () => void;
}) {
  const name = useNames(session, [internship.studentId, internship.supervisorId]);
  const { notice, announce } = useNotice();

  return (
    <>
      <p>
        <a href={pagePath('/stages')}>Retour aux stages</a>
      </p>
      <PageHeader title={`Stage chez ${internship.organizationName}`} />
      <p>
        <InternshipStatusBadge status={internship.status} />
      </p>
      {notice}
      {internship.status === 'rejected' && internship.reason && (
        <Alert tone="error" title="Motif du refus">
          <p className={styles.text}>{internship.reason}</p>
        </Alert>
      )}
      <InternshipActions
        session={session}
        internship={internship}
        onDone={(message) => {
          announce(message);
          reload();
        }}
      />
      <InternshipDetails internship={internship} name={name} />
    </>
  );
}

function InternshipLoader({ session, id }: { session: Session; id: string }) {
  const internship = useApi<Internship>(apiPath(`/internships/${encodeURIComponent(id)}`));
  return (
    <Loaded resource={internship}>
      {(data) => <Detail session={session} internship={data} reload={internship.reload} />}
    </Loaded>
  );
}

export function InternshipPage({ params }: ModulePageProps) {
  return (
    <Screen section="/stages">
      {(session) => <InternshipLoader session={session} id={params['id'] ?? ''} />}
    </Screen>
  );
}
