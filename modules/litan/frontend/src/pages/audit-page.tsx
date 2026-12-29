'use client';

import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, DataTable, PageHeader, TextField } from '@estin/shell-ui';
import { litanApi, type AuditLogItem } from '../api';
import { formatDateTime, formatPerson } from '../ui/labels';

export function AuditPage() {
  const [items, setItems] = useState<AuditLogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [actorPersonId, setActorPersonId] = useState('');
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await litanApi.listAudit({
      actorPersonId: actorPersonId || undefined,
      action: action || undefined,
      entityType: entityType || undefined,
    });
    setItems(res.items);
    setTotal(res.total);
    setError(null);
  }, [actorPersonId, action, entityType]);

  useEffect(() => {
    let active = true;
    litanApi
      .listAudit({
        actorPersonId: actorPersonId || undefined,
        action: action || undefined,
        entityType: entityType || undefined,
      })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setTotal(res.total);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Erreur lors du chargement du journal.');
      });
    return () => {
      active = false;
    };
  }, [actorPersonId, action, entityType]);

  return (
    <>
      <PageHeader
        title="Journal d'audit LITAN"
        description={`${total} opération(s) enregistrée(s) en ajout seul.`}
      />

      {error && <Alert tone="error">{error}</Alert>}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '0.75rem',
          alignItems: 'end',
          marginBottom: '1rem',
        }}
      >
        <TextField
          label="Acteur (personId)"
          name="actor"
          value={actorPersonId}
          onChange={(e) => setActorPersonId(e.target.value)}
        />
        <TextField
          label="Action"
          name="action"
          value={action}
          onChange={(e) => setAction(e.target.value)}
          placeholder="Ex. LOAN_APPROVE"
        />
        <TextField
          label="Entité"
          name="entityType"
          value={entityType}
          onChange={(e) => setEntityType(e.target.value)}
          placeholder="Ex. Equipment, Loan"
        />
        <Button type="submit" variant="secondary">
          Filtrer
        </Button>
      </form>

      <DataTable
        caption="Journal des opérations LITAN"
        hideCaption
        rows={items}
        getRowKey={(row) => row.id}
        emptyMessage="Aucune opération trouvée."
        columns={[
          { key: 'createdAt', header: 'Date', render: (row) => formatDateTime(row.createdAt) },
          {
            key: 'actor',
            header: 'Acteur',
            render: (row) => formatPerson(row.actor, row.actorPersonId),
          },
          { key: 'action', header: 'Action' },
          { key: 'entityType', header: 'Entité' },
          { key: 'entityId', header: 'Identifiant', render: (row) => row.entityId ?? '—' },
        ]}
      />
    </>
  );
}
