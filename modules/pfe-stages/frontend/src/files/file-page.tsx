'use client';

import { PageHeader, type ModulePageProps } from '@estin/shell-ui';
import { apiPath, pagePath } from '../lib/paths';
import { isStudent, type Session } from '../lib/session';
import { useApi } from '../lib/use-api';
import { Loaded } from '../ui/page-states';
import { Screen } from '../ui/screen';
import { FileView } from './file-view';
import type { PfeFile } from './types';

function FileLoader({ session, id }: { session: Session; id: string }) {
  const file = useApi<PfeFile>(apiPath(`/files/${encodeURIComponent(id)}`));
  return (
    <>
      {!isStudent(session) && (
        <p>
          <a href={pagePath('/dossiers')}>Retour aux dossiers</a>
        </p>
      )}
      <PageHeader title="Dossier de PFE" />
      <Loaded resource={file}>
        {(data) => <FileView session={session} file={data} reload={file.reload} />}
      </Loaded>
    </>
  );
}

export function FilePage({ params }: ModulePageProps) {
  return (
    <Screen section="/dossiers">
      {(session) => <FileLoader session={session} id={params['id'] ?? ''} />}
    </Screen>
  );
}
