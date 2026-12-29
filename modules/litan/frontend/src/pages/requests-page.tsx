'use client';

import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, DataTable, PageHeader, TextField } from '@estin/shell-ui';
import { litanApi, type RequestItem } from '../api';
import type { LitanPageProps } from '../space/with-space';
import { formatDate, formatPerson, REQUEST_STATUS_LABELS, REQUEST_TYPE_LABELS } from '../ui/labels';

const NEXT_STATUS: Record<string, Array<{ status: string; label: string }>> = {
  PENDING: [
    { status: 'APPROVED', label: 'Valider' },
    { status: 'REJECTED', label: 'Refuser' },
  ],
  APPROVED: [
    { status: 'IN_PROGRESS', label: 'Passer en cours' },
    { status: 'REJECTED', label: 'Refuser' },
  ],
  IN_PROGRESS: [{ status: 'DELIVERED', label: 'Marquer livrée' }],
};

export function RequestsPage({ roles }: LitanPageProps) {
  const canTransition = roles.includes('administration') || roles.includes('department-head');
  const [items, setItems] = useState<RequestItem[]>([]);
  const [type, setType] = useState<'NEW_EQUIPMENT' | 'REPLENISHMENT'>('NEW_EQUIPMENT');
  const [itemLabel, setItemLabel] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [justification, setJustification] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await litanApi.listRequests();
    setItems(res.items);
    setError(null);
  }, []);

  useEffect(() => {
    let active = true;
    litanApi
      .listRequests()
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Erreur lors du chargement des demandes.');
      });
    return () => {
      active = false;
    };
  }, []);

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await litanApi.createRequest({
        type,
        itemLabel,
        quantity: Number(quantity) || 1,
        justification,
      });
      setItemLabel('');
      setQuantity('1');
      setJustification('');
      setNotice('Demande enregistrée.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la création.');
    }
  }

  async function onTransition(id: string, status: string) {
    setError(null);
    setNotice(null);
    try {
      await litanApi.transitionRequest(id, status);
      setNotice(`Demande passée au statut « ${REQUEST_STATUS_LABELS[status] ?? status} ».`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transition impossible.');
    }
  }

  return (
    <>
      <PageHeader
        title="Demandes internes"
        description="Déclaration de besoin en nouveau matériel ou réapprovisionnement de composants."
      />

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <form
        onSubmit={onCreate}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '0.75rem',
          alignItems: 'end',
          marginBottom: '1.25rem',
          padding: '1rem',
          border: '1px solid #e2e8f0',
          borderRadius: '0.5rem',
        }}
      >
        <div className="ds-field">
          <label className="ds-field__label" htmlFor="req-type">
            Type
          </label>
          <select
            id="req-type"
            className="ds-field__input"
            value={type}
            onChange={(e) => setType(e.target.value as 'NEW_EQUIPMENT' | 'REPLENISHMENT')}
          >
            <option value="NEW_EQUIPMENT">Nouveau matériel</option>
            <option value="REPLENISHMENT">Réapprovisionnement</option>
          </select>
        </div>
        <TextField
          label="Article souhaité"
          name="itemLabel"
          required
          value={itemLabel}
          onChange={(e) => setItemLabel(e.target.value)}
        />
        <TextField
          label="Quantité"
          name="quantity"
          type="number"
          min={1}
          required
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
        />
        <TextField
          label="Justification"
          name="justification"
          required
          value={justification}
          onChange={(e) => setJustification(e.target.value)}
        />
        <Button type="submit">Déclarer le besoin</Button>
      </form>

      <DataTable
        caption="Liste des demandes internes"
        hideCaption
        rows={items}
        getRowKey={(row) => row.id}
        emptyMessage="Aucune demande enregistrée."
        columns={[
          { key: 'createdAt', header: 'Date', render: (row) => formatDate(row.createdAt) },
          {
            key: 'type',
            header: 'Type',
            render: (row) => REQUEST_TYPE_LABELS[row.type] ?? row.type,
          },
          { key: 'itemLabel', header: 'Article' },
          { key: 'quantity', header: 'Qté', align: 'right' },
          {
            key: 'requester',
            header: 'Demandeur',
            render: (row) => formatPerson(row.requester, row.requesterPersonId),
          },
          {
            key: 'status',
            header: 'Statut',
            render: (row) => REQUEST_STATUS_LABELS[row.status] ?? row.status,
          },
          ...(canTransition
            ? [
                {
                  key: 'actions',
                  header: 'Avancement',
                  render: (row: RequestItem) => (
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      {(NEXT_STATUS[row.status] ?? []).map((opt) => (
                        <Button
                          key={opt.status}
                          size="sm"
                          variant={opt.status === 'REJECTED' ? 'danger' : 'secondary'}
                          onClick={() => onTransition(row.id, opt.status)}
                        >
                          {opt.label}
                        </Button>
                      ))}
                    </div>
                  ),
                },
              ]
            : []),
        ]}
      />
    </>
  );
}
