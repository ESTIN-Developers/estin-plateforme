'use client';

import { useEffect, useState } from 'react';
import { Alert, ApiClientError, PageHeader, apiGet } from '@estin/shell-ui';

type ApiState = { kind: 'loading' } | { kind: 'ok' } | { kind: 'error'; message: string };

export function HomePage() {
  const [api, setApi] = useState<ApiState>({ kind: 'loading' });

  useEffect(() => {
    let active = true;
    apiGet<{ status: string }>('/api/v1/__module__/health')
      .then(() => active && setApi({ kind: 'ok' }))
      .catch((error: unknown) => {
        if (!active) return;
        const message = error instanceof ApiClientError ? error.message : 'Erreur inconnue.';
        setApi({ kind: 'error', message });
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      <PageHeader
        title="__MODULE_LABEL__"
        description="Page d'accueil du module, créée depuis le gabarit."
      />
      {api.kind === 'loading' && <p>Connexion à l&apos;API du module…</p>}
      {api.kind === 'ok' && (
        <Alert tone="success" title="API joignable">
          Le backend du module répond sur <code>/api/v1/__module__</code>.
        </Alert>
      )}
      {api.kind === 'error' && (
        <Alert tone="error" title="API injoignable">
          {api.message}
        </Alert>
      )}
    </>
  );
}
