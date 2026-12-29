'use client';

import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, DataTable, PageHeader, TextField } from '@estin/shell-ui';
import { litanApi, type EquipmentItem, type RefItem } from '../api';
import { LITAN_PATHS } from '../paths';
import type { LitanPageProps } from '../space/with-space';
import { EQUIPMENT_STATUS_LABELS, formatPerson } from '../ui/labels';

export function CataloguePage({ roles }: LitanPageProps) {
  const isAdmin = roles.includes('administration');
  const [items, setItems] = useState<EquipmentItem[]>([]);
  const [total, setTotal] = useState(0);
  const [categories, setCategories] = useState<RefItem[]>([]);
  const [locations, setLocations] = useState<RefItem[]>([]);
  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const res = await litanApi.listEquipment({
      q: q || undefined,
      categoryId: categoryId || undefined,
      locationId: locationId || undefined,
      status: status || undefined,
    });
    setItems(res.items);
    setTotal(res.total);
    setError(null);
    setLoading(false);
  }, [q, categoryId, locationId, status]);

  useEffect(() => {
    void Promise.all([
      litanApi.listReferential('categories').then((r) => setCategories(r.items)),
      litanApi.listReferential('locations').then((r) => setLocations(r.items)),
    ]).catch(() => undefined);
  }, []);

  useEffect(() => {
    let active = true;
    litanApi
      .listEquipment({
        q: q || undefined,
        categoryId: categoryId || undefined,
        locationId: locationId || undefined,
        status: status || undefined,
      })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setTotal(res.total);
        setError(null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Erreur lors du chargement du catalogue.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [q, categoryId, locationId, status]);

  const exportParams = new URLSearchParams();
  if (q) exportParams.set('q', q);
  if (categoryId) exportParams.set('categoryId', categoryId);
  if (locationId) exportParams.set('locationId', locationId);
  if (status) exportParams.set('status', status);

  return (
    <>
      <PageHeader
        title="Catalogue du matériel"
        description={`${total} matériel(s) recensé(s) dans le laboratoire LITAN.`}
        actions={
          isAdmin ? (
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <a
                className="ds-button ds-button--secondary"
                href={`/api/v1/litan/equipment/export?format=xlsx&${exportParams.toString()}`}
              >
                Export Excel
              </a>
              <a
                className="ds-button ds-button--secondary"
                href={`/api/v1/litan/equipment/export?format=pdf&${exportParams.toString()}`}
              >
                Export PDF
              </a>
              <a className="ds-button ds-button--primary" href={LITAN_PATHS.newEquipment}>
                Nouveau matériel
              </a>
            </div>
          ) : undefined
        }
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
          label="Recherche (référence ou désignation)"
          name="q"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ex. LIT-MES-001, oscilloscope…"
        />
        <div className="ds-field">
          <label className="ds-field__label" htmlFor="cat-filter">
            Catégorie
          </label>
          <select
            id="cat-filter"
            className="ds-field__input"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            <option value="">Toutes</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="ds-field">
          <label className="ds-field__label" htmlFor="loc-filter">
            Emplacement
          </label>
          <select
            id="loc-filter"
            className="ds-field__input"
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
          >
            <option value="">Tous</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
        <div className="ds-field">
          <label className="ds-field__label" htmlFor="status-filter">
            État
          </label>
          <select
            id="status-filter"
            className="ds-field__input"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">Tous</option>
            {Object.entries(EQUIPMENT_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" variant="secondary" loading={loading}>
          Filtrer
        </Button>
      </form>

      <DataTable
        caption="Inventaire du matériel LITAN"
        hideCaption
        rows={items}
        getRowKey={(row) => row.id}
        emptyMessage="Aucun matériel ne correspond aux filtres."
        columns={[
          {
            key: 'reference',
            header: 'Référence',
            render: (row) => <a href={LITAN_PATHS.equipmentDetail(row.id)}>{row.reference}</a>,
          },
          { key: 'designation', header: 'Désignation' },
          { key: 'category', header: 'Catégorie', render: (row) => row.category.name },
          {
            key: 'location',
            header: 'Emplacement',
            render: (row) => row.location?.name ?? '—',
          },
          {
            key: 'status',
            header: 'État',
            render: (row) => EQUIPMENT_STATUS_LABELS[row.status] ?? row.status,
          },
          {
            key: 'holder',
            header: 'Détenteur / Équipe',
            render: (row) =>
              row.currentPersonId
                ? formatPerson(row.currentPerson, row.currentPersonId)
                : (row.assignedTeam?.name ?? '—'),
          },
        ]}
      />
    </>
  );
}
