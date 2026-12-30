'use client';

import { useCallback, useState } from 'react';
import { TextField } from '@estin/shell-ui';
import { get, type Query } from '../api';
import { useDebounced, useLoaded } from '../hooks';
import { m } from '../i18n';
import type { Page } from '../types';
import { Select } from '../ui';

/**
 * Choix dans une longue liste (matériel, composants) : un champ de recherche filtre côté serveur la
 * liste déroulante, limitée à 20 lignes. Natif, donc utilisable au clavier et au lecteur d'écran.
 */
export function SearchSelect<T extends { id: string }>({
  label,
  name,
  path,
  query,
  toLabel,
  value,
  onChange,
  error,
  initial,
}: {
  label: string;
  name: string;
  path: string;
  query?: Query | undefined;
  toLabel: (item: T) => string;
  value: T | undefined;
  onChange: (item: T | undefined) => void;
  error?: string | undefined;
  /** Élément proposé d'office, même hors de la première page. */
  initial?: T | undefined;
}) {
  const [text, setText] = useState('');
  const q = useDebounced(text.trim());
  const filter = JSON.stringify(query ?? {});
  const { state } = useLoaded(
    useCallback(
      () => get<Page<T>>(path, { q, ...(JSON.parse(filter) as Query) }),
      [path, q, filter],
    ),
  );
  const found = state.status === 'ready' ? state.data.data : [];
  const extra = [value, initial].filter(
    (item, index, all): item is T =>
      item !== undefined &&
      !found.some((other) => other.id === item.id) &&
      all.findIndex((other) => other?.id === item.id) === index,
  );
  const items = [...extra, ...found];
  return (
    <>
      <TextField
        label={`${m.common.search} : ${label}`}
        name={`${name}-recherche`}
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <Select
        label={label}
        name={name}
        required
        placeholder={m.common.choose}
        options={items.map((item) => ({ value: item.id, label: toLabel(item) }))}
        value={value?.id ?? ''}
        onChange={(event) => onChange(items.find((item) => item.id === event.target.value))}
        error={error}
      />
    </>
  );
}
