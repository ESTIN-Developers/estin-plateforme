'use client';

import { useCallback, useState } from 'react';
import { Button, PageHeader, TextField } from '@estin/shell-ui';
import { get } from '../api';
import { StockBadge } from '../components/badges';
import { Filters } from '../components/filters';
import { useReferenceValues } from '../components/reference-select';
import { formatDay } from '../format';
import { useDebounced, useLoaded } from '../hooks';
import { m } from '../i18n';
import { useMe } from '../lab/lab-frame';
import { paths } from '../paths';
import type { Component, Page } from '../types';
import { Await, Checkbox, LinkButton, Pagination, ResponsiveTable, Select } from '../ui';

const NO_FILTER = { q: '', typeId: '', storageId: '', low: false };

/** E8 : stock des composants, filtrable (US08, US10). */
export function ComponentsPage() {
  const me = useMe();
  const [filters, setFilters] = useState(NO_FILTER);
  const [page, setPage] = useState(1);
  const q = useDebounced(filters.q.trim());
  const { typeId, storageId, low } = filters;
  const { state, reload } = useLoaded(
    useCallback(
      () => get<Page<Component>>('/components', { q, typeId, storageId, low, page }),
      [q, typeId, storageId, low, page],
    ),
  );
  const references = useReferenceValues();
  const set = (change: Partial<typeof NO_FILTER>) => {
    setFilters({ ...filters, ...change });
    setPage(1);
  };

  return (
    <>
      <PageHeader
        title={m.components.title}
        actions={
          me.can('manageComponents') && (
            <LinkButton href={paths.newComponent} variant="primary">
              {m.components.add}
            </LinkButton>
          )
        }
      />
      <TextField
        label={m.components.searchLabel}
        name="q"
        type="search"
        maxLength={100}
        value={filters.q}
        onChange={(event) => set({ q: event.target.value })}
      />
      <Filters onReset={() => set(NO_FILTER)}>
        <Select
          label={m.components.type}
          name="typeId"
          placeholder={m.common.all}
          options={references.options('component_type')}
          value={typeId}
          onChange={(event) => set({ typeId: event.target.value })}
        />
        <Select
          label={m.components.storage}
          name="storageId"
          placeholder={m.common.all}
          options={references.options('storage')}
          value={storageId}
          onChange={(event) => set({ storageId: event.target.value })}
        />
        <Checkbox
          label={m.components.lowOnly}
          checked={low}
          onChange={(event) => set({ low: event.target.checked })}
        />
      </Filters>
      <Await of={state} reload={reload}>
        {(components) => (
          <>
            <ResponsiveTable
              caption={m.components.title}
              rows={components.data}
              rowKey={(row) => row.id}
              empty={
                <>
                  <p>{m.components.empty}</p>
                  <Button variant="secondary" onClick={() => set(NO_FILTER)}>
                    {m.common.reset}
                  </Button>
                </>
              }
              columns={[
                {
                  key: 'name',
                  header: m.components.name,
                  card: 'title',
                  render: (row) => <a href={paths.component(row.id)}>{row.name}</a>,
                },
                { key: 'type', header: m.components.type, render: (row) => row.type.label },
                {
                  key: 'quantity',
                  header: m.components.quantity,
                  align: 'right',
                  render: (row) => row.quantity,
                },
                {
                  key: 'threshold',
                  header: m.components.threshold,
                  align: 'right',
                  render: (row) => row.threshold,
                },
                {
                  key: 'storage',
                  header: m.components.storage,
                  render: (row) => row.storage.label,
                },
                {
                  key: 'enteredOn',
                  header: m.components.enteredOn,
                  render: (row) => formatDay(row.enteredOn),
                },
                {
                  key: 'lastExitOn',
                  header: m.components.lastExitOn,
                  render: (row) => formatDay(row.lastExitOn),
                },
                {
                  key: 'low',
                  header: m.components.stock,
                  render: (row) => <StockBadge low={row.low} />,
                },
              ]}
            />
            <Pagination page={components.pagination} onChange={setPage} />
          </>
        )}
      </Await>
    </>
  );
}
