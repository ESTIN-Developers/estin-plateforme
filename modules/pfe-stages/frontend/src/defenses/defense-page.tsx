'use client';

import { PageHeader, type ModulePageProps } from '@estin/shell-ui';
import { apiPath, pagePath } from '../lib/paths';
import type { Session } from '../lib/session';
import { useApi } from '../lib/use-api';
import { Loaded } from '../ui/page-states';
import { Screen } from '../ui/screen';
import { DefenseView } from './defense-view';
import type { Defense } from './types';

function DefenseLoader({ session, id }: { session: Session; id: string }) {
  const defense = useApi<Defense>(apiPath(`/defenses/${encodeURIComponent(id)}`));
  return (
    <>
      <p>
        <a href={pagePath('/soutenances')}>Retour aux soutenances</a>
      </p>
      <PageHeader title="Soutenance de PFE" />
      <Loaded resource={defense}>
        {(data) => <DefenseView session={session} defense={data} reload={defense.reload} />}
      </Loaded>
    </>
  );
}

export function DefensePage({ params }: ModulePageProps) {
  return (
    <Screen section="/soutenances">
      {(session) => <DefenseLoader session={session} id={params['id'] ?? ''} />}
    </Screen>
  );
}
