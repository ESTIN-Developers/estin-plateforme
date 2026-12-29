'use client';

import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, DataTable, PageHeader, TextField } from '@estin/shell-ui';
import { litanApi, type ComponentItem, type RefItem } from '../api';
import type { LitanPageProps } from '../space/with-space';
import { formatDate } from '../ui/labels';

export function ComponentsPage({ roles }: LitanPageProps) {
  const isAdmin = roles.includes('administration');
  const [items, setItems] = useState<ComponentItem[]>([]);
  const [locations, setLocations] = useState<RefItem[]>([]);
  const [lowOnly, setLowOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [type, setType] = useState('');
  const [quantity, setQuantity] = useState('0');
  const [minThreshold, setMinThreshold] = useState('5');
  const [locationId, setLocationId] = useState('');

  const load = useCallback(async () => {
    const res = await litanApi.listComponents(lowOnly);
    setItems(res.items);
    setError(null);
  }, [lowOnly]);

  useEffect(() => {
    let active = true;
    litanApi
      .listComponents(lowOnly)
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Erreur lors du chargement des composants.');
      });
    if (isAdmin) {
      void litanApi
        .listReferential('locations')
        .then((r) => setLocations(r.items))
        .catch(() => undefined);
    }
    return () => {
      active = false;
    };
  }, [lowOnly, isAdmin]);

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await litanApi.createComponent({
        name,
        type,
        quantity: Number(quantity) || 0,
        minThreshold: Number(minThreshold) || 0,
        locationId: locationId || null,
      });
      setName('');
      setType('');
      setQuantity('0');
      setNotice('Composant créé.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la création.');
    }
  }

  async function onQuickMove(id: string, moveType: 'IN' | 'OUT') {
    const raw = window.prompt(
      moveType === 'IN' ? 'Quantité à ajouter (entrée) :' : 'Quantité à retirer (sortie) :',
      '1',
    );
    if (!raw) return;
    const qty = Number.parseInt(raw, 10);
    if (!Number.isFinite(qty) || qty <= 0) return;
    setError(null);
    setNotice(null);
    try {
      await litanApi.recordMovement(id, {
        type: moveType,
        reason: moveType === 'IN' ? 'RECEIPT' : 'LOAN',
        quantity: qty,
      });
      setNotice(`Mouvement ${moveType === 'IN' ? 'entrée' : 'sortie'} de ${qty} enregistré.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mouvement refusé.');
    }
  }

  return (
    <>
      <PageHeader
        title="Stock des composants"
        description="Inventaire des consommables et composants électroniques avec seuils d'alerte."
        actions={
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <Button variant="secondary" onClick={() => setLowOnly((v) => !v)}>
              {lowOnly ? 'Afficher tous' : 'Stocks faibles uniquement'}
            </Button>
            {isAdmin && (
              <>
                <a
                  className="ds-button ds-button--secondary"
                  href="/api/v1/litan/components/export?format=xlsx"
                >
                  Export Excel
                </a>
                <a
                  className="ds-button ds-button--secondary"
                  href="/api/v1/litan/components/export?format=pdf"
                >
                  Export PDF
                </a>
              </>
            )}
          </div>
        }
      />

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      {isAdmin && (
        <form
          onSubmit={onCreate}
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
            gap: '0.75rem',
            alignItems: 'end',
            marginBottom: '1.25rem',
            padding: '1rem',
            border: '1px solid #e2e8f0',
            borderRadius: '0.5rem',
          }}
        >
          <TextField
            label="Nom"
            name="name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <TextField
            label="Type"
            name="type"
            required
            value={type}
            onChange={(e) => setType(e.target.value)}
          />
          <TextField
            label="Quantité"
            name="quantity"
            type="number"
            min={0}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
          <TextField
            label="Seuil minimal"
            name="minThreshold"
            type="number"
            min={0}
            value={minThreshold}
            onChange={(e) => setMinThreshold(e.target.value)}
          />
          <div className="ds-field">
            <label className="ds-field__label" htmlFor="comp-loc">
              Emplacement
            </label>
            <select
              id="comp-loc"
              className="ds-field__input"
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
            >
              <option value="">Non précisé</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
          <Button type="submit">Ajouter</Button>
        </form>
      )}

      <DataTable
        caption="Composants en stock"
        hideCaption
        rows={items}
        getRowKey={(row) => row.id}
        emptyMessage="Aucun composant enregistré."
        columns={[
          { key: 'name', header: 'Nom' },
          { key: 'type', header: 'Type' },
          { key: 'quantity', header: 'Stock', align: 'right' },
          { key: 'minThreshold', header: 'Seuil', align: 'right' },
          {
            key: 'alert',
            header: 'Statut',
            render: (row) => (row.lowStock ? 'Stock faible' : 'OK'),
          },
          {
            key: 'location',
            header: 'Emplacement',
            render: (row) => row.location?.name ?? '—',
          },
          {
            key: 'entryDate',
            header: 'Dernière entrée',
            render: (row) => formatDate(row.entryDate),
          },
          ...(isAdmin
            ? [
                {
                  key: 'actions',
                  header: 'Mouvements',
                  render: (row: ComponentItem) => (
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => onQuickMove(row.id, 'IN')}
                      >
                        + Entrée
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => onQuickMove(row.id, 'OUT')}
                      >
                        − Sortie
                      </Button>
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
