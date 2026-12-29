'use client';

import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, DataTable, PageHeader, TextField } from '@estin/shell-ui';
import { litanApi, type RefItem } from '../api';

type RefKind = 'categories' | 'locations' | 'suppliers' | 'teams';

const LABELS: Record<RefKind, string> = {
  categories: 'Catégories',
  locations: 'Emplacements',
  suppliers: 'Fournisseurs',
  teams: 'Équipes du laboratoire',
};

export function ReferentialsPage() {
  const [tab, setTab] = useState<RefKind>('categories');
  const [items, setItems] = useState<RefItem[]>([]);
  const [name, setName] = useState('');
  const [extra, setExtra] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await litanApi.listReferential(tab);
    setItems(res.items);
    setError(null);
  }, [tab]);

  useEffect(() => {
    let active = true;
    litanApi
      .listReferential(tab)
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Erreur de chargement.');
      });
    return () => {
      active = false;
    };
  }, [tab]);

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const payload =
        tab === 'locations'
          ? { name, roomId: extra.trim() || null }
          : tab === 'suppliers'
            ? { name, contact: extra.trim() || null }
            : tab === 'teams'
              ? { name, departmentId: extra.trim() || null }
              : { name };
      await litanApi.createReferential(tab, payload);
      setName('');
      setExtra('');
      setNotice('Élément ajouté.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Création impossible.');
    }
  }

  async function onDelete(id: string) {
    setError(null);
    setNotice(null);
    try {
      await litanApi.deleteReferential(tab, id);
      setNotice('Élément supprimé.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    }
  }

  async function onSyncRooms() {
    setError(null);
    setNotice(null);
    try {
      const res = await litanApi.syncEstinRooms();
      setNotice(
        `Synchronisation P2 terminée : ${res.created} créé(s), ${res.linked} lié(s) sur ${res.totalRooms} salle(s).`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Synchronisation P2 impossible.');
    }
  }

  return (
    <>
      <PageHeader
        title="Référentiels LITAN"
        description="Gestion des catégories, emplacements (liés aux salles ESTIN P2), fournisseurs et équipes."
        actions={
          tab === 'locations' ? (
            <Button variant="secondary" onClick={onSyncRooms}>
              Synchroniser les salles ESTIN (P2)
            </Button>
          ) : undefined
        }
      />

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
        {(Object.keys(LABELS) as RefKind[]).map((k) => (
          <Button
            key={k}
            variant={tab === k ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => {
              setTab(k);
              setName('');
              setExtra('');
            }}
          >
            {LABELS[k]}
          </Button>
        ))}
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <form
        onSubmit={onCreate}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '0.75rem',
          alignItems: 'end',
          marginBottom: '1.25rem',
        }}
      >
        <TextField
          label={`Nom (${LABELS[tab]})`}
          name="refName"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        {tab === 'locations' && (
          <TextField
            label="Identifiant salle P2 (optionnel)"
            name="roomId"
            value={extra}
            onChange={(e) => setExtra(e.target.value)}
            placeholder="Ex. sal-b101"
          />
        )}
        {tab === 'suppliers' && (
          <TextField
            label="Contact (optionnel)"
            name="contact"
            value={extra}
            onChange={(e) => setExtra(e.target.value)}
          />
        )}
        {tab === 'teams' && (
          <TextField
            label="Département P2 (optionnel)"
            name="departmentId"
            value={extra}
            onChange={(e) => setExtra(e.target.value)}
            placeholder="Ex. dep-0002"
          />
        )}
        <Button type="submit">Ajouter</Button>
      </form>

      <DataTable
        caption={LABELS[tab]}
        hideCaption
        rows={items}
        getRowKey={(row) => row.id}
        emptyMessage="Aucun élément enregistré."
        columns={[
          { key: 'name', header: 'Nom' },
          ...(tab === 'locations'
            ? [{ key: 'roomId', header: 'Salle P2', render: (row: RefItem) => row.roomId ?? '—' }]
            : []),
          ...(tab === 'suppliers'
            ? [{ key: 'contact', header: 'Contact', render: (row: RefItem) => row.contact ?? '—' }]
            : []),
          ...(tab === 'teams'
            ? [
                {
                  key: 'departmentId',
                  header: 'Département P2',
                  render: (row: RefItem) => row.departmentId ?? '—',
                },
              ]
            : []),
          {
            key: 'actions',
            header: 'Actions',
            render: (row) => (
              <Button size="sm" variant="danger" onClick={() => onDelete(row.id)}>
                Supprimer
              </Button>
            ),
          },
        ]}
      />
    </>
  );
}
