'use client';

import { useEffect, useState } from 'react';
import { Alert, Button, PageHeader, TextField } from '@estin/shell-ui';
import { litanApi, type RefItem } from '../api';
import { LITAN_PATHS } from '../paths';

export function NewEquipmentPage() {
  const [categories, setCategories] = useState<RefItem[]>([]);
  const [locations, setLocations] = useState<RefItem[]>([]);
  const [suppliers, setSuppliers] = useState<RefItem[]>([]);
  const [reference, setReference] = useState('');
  const [designation, setDesignation] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [acquisitionDate, setAcquisitionDate] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([
      litanApi.listReferential('categories').then((r) => setCategories(r.items)),
      litanApi.listReferential('locations').then((r) => setLocations(r.items)),
      litanApi.listReferential('suppliers').then((r) => setSuppliers(r.items)),
    ]).catch(() => undefined);
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const created = await litanApi.createEquipment({
        reference,
        designation,
        categoryId,
        locationId: locationId || null,
        supplierId: supplierId || null,
        acquisitionDate: acquisitionDate || null,
        notes: notes || null,
      });
      setCreatedId(created.id);
      setReference('');
      setDesignation('');
      setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible d'enregistrer le matériel.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Enregistrer un matériel"
        description="Ajoute un équipement à l'inventaire du laboratoire LITAN."
        actions={
          <a className="ds-button ds-button--secondary" href={LITAN_PATHS.catalogue}>
            Retour au catalogue
          </a>
        }
      />

      {error && <Alert tone="error">{error}</Alert>}
      {createdId && (
        <Alert tone="success">
          Matériel enregistré.{' '}
          <a href={LITAN_PATHS.equipmentDetail(createdId)}>Ouvrir la fiche matériel</a>
        </Alert>
      )}

      <form onSubmit={onSubmit} style={{ display: 'grid', gap: '1rem', maxWidth: '38rem' }}>
        <TextField
          label="Référence unique"
          name="reference"
          required
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          placeholder="Ex. LIT-MES-004"
        />
        <TextField
          label="Désignation"
          name="designation"
          required
          value={designation}
          onChange={(e) => setDesignation(e.target.value)}
          placeholder="Ex. Analyseur logique 16 canaux"
        />
        <div className="ds-field">
          <label className="ds-field__label" htmlFor="new-cat">
            Catégorie (obligatoire)
          </label>
          <select
            id="new-cat"
            className="ds-field__input"
            required
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            <option value="">Choisir une catégorie…</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="ds-field">
          <label className="ds-field__label" htmlFor="new-loc">
            Emplacement
          </label>
          <select
            id="new-loc"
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
        <div className="ds-field">
          <label className="ds-field__label" htmlFor="new-sup">
            Fournisseur
          </label>
          <select
            id="new-sup"
            className="ds-field__input"
            value={supplierId}
            onChange={(e) => setSupplierId(e.target.value)}
          >
            <option value="">Non précisé</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <TextField
          label="Date d'acquisition"
          name="acquisitionDate"
          type="date"
          value={acquisitionDate}
          onChange={(e) => setAcquisitionDate(e.target.value)}
        />
        <TextField
          label="Notes"
          name="notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
        <div>
          <Button type="submit" loading={submitting}>
            Enregistrer le matériel
          </Button>
        </div>
      </form>
    </>
  );
}
