'use client';

import { Alert, Button, apiSend } from '@estin/shell-ui';
import { apiPath, openPage } from '../lib/paths';
import { useSubmit } from '../lib/use-submit';
import type { Subject } from './types';

/** Copie le sujet d'une année précédente en brouillon, puis l'ouvre pour relecture. */
export function ReuseButton({ subject }: { subject: Pick<Subject, 'id' | 'title'> }) {
  const reuse = useSubmit();
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        loading={reuse.pending}
        aria-label={`Réutiliser « ${subject.title} »`}
        onClick={() =>
          void reuse.run(
            () => apiSend<Subject>('POST', apiPath(`/subjects/${subject.id}/reuse`)),
            (copy) => openPage(`/sujets/${copy.id}/modifier`),
          )
        }
      >
        Réutiliser
      </Button>
      {reuse.error && <Alert tone="error">{reuse.error.message}</Alert>}
    </>
  );
}
