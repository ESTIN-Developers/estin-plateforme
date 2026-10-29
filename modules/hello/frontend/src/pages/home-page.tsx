'use client';

import { useEffect, useState } from 'react';
import { Alert, ApiClientError, DataTable, PageHeader, apiGet } from '@estin/shell-ui';

interface ModuleStatus {
  module: string;
  label: string;
  message: string;
}

type ApiState =
  { kind: 'loading' } | { kind: 'ok'; status: ModuleStatus } | { kind: 'error'; message: string };

export function HomePage() {
  const [api, setApi] = useState<ApiState>({ kind: 'loading' });

  useEffect(() => {
    let active = true;
    apiGet<ModuleStatus>('/api/v1/hello')
      .then((status) => active && setApi({ kind: 'ok', status }))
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
        title="Hello module"
        description="Module de démonstration : une page de la coque qui appelle l'API de son module."
      />
      {api.kind === 'loading' && <p>Connexion à l&apos;API du module…</p>}
      {api.kind === 'ok' && (
        <>
          <Alert tone="success" title="Réponse de GET /api/v1/hello">
            {api.status.message}
          </Alert>
          <DataTable
            caption="Réponse de l'API"
            columns={[
              { key: 'field', header: 'Champ' },
              { key: 'value', header: 'Valeur' },
            ]}
            rows={Object.entries(api.status).map(([field, value]) => ({ field, value }))}
            getRowKey={(row) => row.field}
          />
        </>
      )}
      {api.kind === 'error' && (
        <Alert tone="error" title="API injoignable">
          {api.message}
        </Alert>
      )}
    </>
  );
}
