'use client';

import { useState } from 'react';
import { Alert, PageHeader, type ModulePageProps } from '@estin/shell-ui';
import { apiPath, pagePath } from '../lib/paths';
import { isAdmin, type Session } from '../lib/session';
import { useApi } from '../lib/use-api';
import { useNames } from '../lib/use-names';
import { fileStatusText } from '../files/labels';
import type { PfeFile } from '../files/types';
import { Loaded } from '../ui/page-states';
import { Screen } from '../ui/screen';
import styles from '../ui/ui.module.css';
import { useNotice } from '../ui/use-notice';
import { ScheduleForm } from './schedule-form';
import type { Defense } from './types';

function Summary({ session, file }: { session: Session; file: PfeFile }) {
  const name = useNames(session, [file.studentId]);
  return (
    <dl className={styles.details}>
      <dt>Étudiant</dt>
      <dd>{name(file.studentId)}</dd>
      <dt>Sujet</dt>
      <dd>{file.subjectTitle}</dd>
    </dl>
  );
}

function Scheduling({ session, id }: { session: Session; id: string }) {
  const file = useApi<PfeFile>(apiPath(`/files/${encodeURIComponent(id)}`));
  const defenseId = file.data?.defenseId;
  const defense = useApi<Defense>(defenseId ? apiPath(`/defenses/${defenseId}`) : null);
  const { notice, announce } = useNotice();
  const [savedId, setSavedId] = useState<string>();

  const save = (text: string) => (result: Defense) => {
    announce(text);
    setSavedId(result.id);
  };

  const form = (data: PfeFile) => {
    if (data.defenseId) {
      return (
        <Loaded resource={defense}>
          {(current) =>
            current.status === 'scheduled' ? (
              <ScheduleForm
                session={session}
                file={data}
                current={current}
                onSaved={save('Modifications enregistrées.')}
              />
            ) : (
              <Alert tone="warning">
                <p>Cette soutenance a eu lieu : elle ne peut plus être modifiée.</p>
                <a href={pagePath(`/soutenances/${current.id}`)}>Voir la soutenance</a>
              </Alert>
            )
          }
        </Loaded>
      );
    }
    if (data.status === 'incomplete') {
      return (
        <Alert tone="warning">
          <p>{fileStatusText(data)}. La soutenance se programme une fois le dossier complet.</p>
          <a href={pagePath(`/dossiers/${data.id}`)}>Voir le dossier</a>
        </Alert>
      );
    }
    return (
      <ScheduleForm
        session={session}
        file={data}
        onSaved={save('Soutenance programmée : les convocations sont envoyées.')}
      />
    );
  };

  return (
    <>
      <p>
        <a href={pagePath(`/dossiers/${encodeURIComponent(id)}`)}>Retour au dossier</a>
      </p>
      <PageHeader title={defenseId ? 'Modifier la soutenance' : 'Programmer la soutenance'} />
      <Loaded resource={file}>
        {(data) => (
          <>
            <Summary session={session} file={data} />
            {notice}
            {savedId ? (
              <p>
                <a href={pagePath(`/soutenances/${savedId}`)}>Voir la soutenance</a>
              </p>
            ) : (
              form(data)
            )}
          </>
        )}
      </Loaded>
    </>
  );
}

export function SchedulePage({ params }: ModulePageProps) {
  return (
    <Screen section="/soutenances" allow={isAdmin}>
      {(session) => <Scheduling session={session} id={params['id'] ?? ''} />}
    </Screen>
  );
}
