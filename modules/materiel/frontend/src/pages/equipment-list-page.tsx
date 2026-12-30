'use client';

import { useCallback, useState } from 'react';
import { Button, PageHeader, TextField } from '@estin/shell-ui';
import { get } from '../api';
import { StateBadge, optionsOf } from '../components/badges';
import { Filters } from '../components/filters';
import { useReferenceValues } from '../components/reference-select';
import { NONE, personLabel } from '../format';
import { useDebounced, useLoaded } from '../hooks';
import { m } from '../i18n';
import { useMe } from '../lab/lab-frame';
import { paths } from '../paths';
import type { Equipment, Page, Person } from '../types';
import { Await, LinkButton, Pagination, ResponsiveTable, Select } from '../ui';

const NO_FILTER = {
  q: '',
  categoryId: '',
  state: '',
  locationId: '',
  supplier: '',
  currentUserId: '',
};
const loadOptions = () =>
  get<{ suppliers: string[]; users: Person[] }>('/equipment/filter-options');

/** E5 : recherche, filtres combinables, 20 résultats par page (US05). */
export function EquipmentListPage() {
  const me = useMe();
  const [filters, setFilters] = useState(NO_FILTER);
  const [page, setPage] = useState(1);
  const q = useDebounced(filters.q.trim());
  const { categoryId, state: equipmentState, locationId, supplier, currentUserId } = filters;
  const { state, reload } = useLoaded(
    useCallback(
      () =>
        get<Page<Equipment>>('/equipment', {
          q,
          categoryId,
          state: equipmentState,
          locationId,
          supplier,
          currentUserId,
          page,
        }),
      [q, categoryId, equipmentState, locationId, supplier, currentUserId, page],
    ),
  );
  const references = useReferenceValues();
  const { state: options } = useLoaded(loadOptions);
  const { suppliers, users } =
    options.status === 'ready' ? options.data : { suppliers: [], users: [] };

  const set = (change: Partial<typeof NO_FILTER>) => {
    setFilters({ ...filters, ...change });
    setPage(1);
  };
  const reset = () => set(NO_FILTER);
  const filter = (
    label: string,
    name: Exclude<keyof typeof NO_FILTER, 'q'>,
    values: { value: string; label: string }[],
    all = m.common.all,
  ) => (
    <Select
      label={label}
      name={name}
      placeholder={all}
      options={values}
      value={filters[name]}
      onChange={(event) => set({ [name]: event.target.value })}
    />
  );

  return (
    <>
      <PageHeader
        title={m.equipment.title}
        actions={
          me.can('manageEquipment') && (
            <LinkButton href={paths.newEquipment} variant="primary">
              {m.equipment.add}
            </LinkButton>
          )
        }
      />
      <TextField
        label={m.equipment.searchLabel}
        name="q"
        type="search"
        maxLength={100}
        value={filters.q}
        onChange={(event) => set({ q: event.target.value })}
      />
      <Filters onReset={reset}>
        {filter(
          m.equipment.category,
          'categoryId',
          references.options('category'),
          m.common.allFeminine,
        )}
        {filter(m.equipment.state, 'state', optionsOf(m.equipment.states))}
        {filter(
          m.equipment.location,
          'locationId',
          references.options('location'),
          m.common.allFeminine,
        )}
        {filter(
          m.equipment.supplier,
          'supplier',
          suppliers.map((name) => ({ value: name, label: name })),
        )}
        {filter(
          m.equipment.currentUser,
          'currentUserId',
          users.map((user) => ({ value: user.id, label: personLabel(user) })),
        )}
      </Filters>
      <Await of={state} reload={reload}>
        {(equipment) => (
          <>
            <ResponsiveTable
              caption={m.equipment.title}
              rows={equipment.data}
              rowKey={(row) => row.id}
              empty={
                <>
                  <p>{m.equipment.empty}</p>
                  <Button variant="secondary" onClick={reset}>
                    {m.common.reset}
                  </Button>
                </>
              }
              columns={[
                {
                  key: 'designation',
                  header: m.equipment.designation,
                  card: 'title',
                  render: (row) => <a href={paths.equipmentItem(row.id)}>{row.designation}</a>,
                },
                { key: 'reference', header: m.equipment.reference, render: (row) => row.reference },
                {
                  key: 'category',
                  header: m.equipment.category,
                  render: (row) => row.category.label,
                },
                {
                  key: 'location',
                  header: m.equipment.location,
                  render: (row) => row.location.label,
                },
                {
                  key: 'state',
                  header: m.equipment.state,
                  render: (row) => <StateBadge state={row.state} />,
                },
                {
                  key: 'user',
                  header: m.equipment.currentUser,
                  render: (row) => (row.currentUser ? personLabel(row.currentUser) : NONE),
                },
              ]}
            />
            <Pagination page={equipment.pagination} onChange={setPage} />
          </>
        )}
      </Await>
    </>
  );
}
