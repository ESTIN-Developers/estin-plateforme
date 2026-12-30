'use client';

import { useCallback, useState } from 'react';
import { Alert, PageHeader, type ModulePageProps } from '@estin/shell-ui';
import { get, patch, post } from '../api';
import { StockBadge } from '../components/badges';
import {
  COMPONENT_FIELDS,
  ComponentFields,
  componentBody,
  componentValues,
  emptyComponent,
} from '../components/component-fields';
import { Notice } from '../components/notice';
import { formatDay, formatInstant, personLabel } from '../format';
import { useLoaded, useSubmission } from '../hooks';
import { m } from '../i18n';
import { useMe } from '../lab/lab-frame';
import { goTo } from '../navigate';
import { paths } from '../paths';
import type { Component, Page, StockMovement } from '../types';
import { Await, Facts, Form, LinkButton, Pagination, ResponsiveTable, Section, css } from '../ui';

export function NewComponentPage() {
  const [values, setValues] = useState(() => emptyComponent());
  const submission = useSubmission();
  const save = () =>
    submission.run(async () => {
      const saved = await post<Component>('/components', componentBody(values));
      goTo(paths.component(saved.id), 'created');
    }, COMPONENT_FIELDS);
  return (
    <>
      <PageHeader title={m.components.newTitle} />
      <Form
        grid
        submission={submission}
        onSubmit={() => void save()}
        submitLabel={m.common.save}
        secondary={<LinkButton href={paths.components}>{m.common.cancel}</LinkButton>}
      >
        <ComponentFields values={values} onChange={setValues} errors={submission.fields} />
      </Form>
    </>
  );
}

export function ComponentPage({ params }: ModulePageProps) {
  const id = params.id ?? '';
  const me = useMe();
  const { state, reload } = useLoaded(useCallback(() => get<Component>(`/components/${id}`), [id]));
  const [version, setVersion] = useState(0);
  return (
    <Await of={state} reload={reload}>
      {(component) => (
        <>
          <PageHeader
            title={component.name}
            actions={
              me.can('borrowComponents') &&
              component.quantity > 0 && (
                <LinkButton href={`${paths.loans}?composant=${id}`}>
                  {m.components.borrow}
                </LinkButton>
              )
            }
          />
          <Notice messages={{ created: m.components.created }} />
          <div className={css.panel}>
            <Facts
              items={[
                [m.components.quantity, component.quantity],
                [m.components.threshold, component.threshold],
                [m.components.stock, <StockBadge key="low" low={component.low} />],
                [m.components.type, component.type.label],
                [m.components.storage, component.storage.label],
                [m.components.enteredOn, formatDay(component.enteredOn)],
                [m.components.lastExitOn, formatDay(component.lastExitOn)],
              ]}
            />
          </div>
          {me.can('manageComponents') && (
            <>
              <EditComponent
                key={`${component.quantity}-${version}`}
                component={component}
                saved={version > 0}
                onSaved={() => {
                  setVersion(version + 1);
                  reload();
                }}
              />
              <StockMovements componentId={id} version={version} />
            </>
          )}
        </>
      )}
    </Await>
  );
}

function EditComponent({
  component,
  saved,
  onSaved,
}: {
  component: Component;
  saved: boolean;
  onSaved: () => void;
}) {
  const [values, setValues] = useState(componentValues(component));
  const submission = useSubmission();
  const save = async () => {
    const before = componentBody(componentValues(component));
    // Seuls les champs modifiés partent : la quantité affichée peut avoir changé entre-temps.
    const changes = Object.fromEntries(
      Object.entries(componentBody(values)).filter(
        ([name, value]) => value !== before[name as keyof typeof before],
      ),
    );
    if (Object.keys(changes).length === 0) return;
    const done = await submission.run(
      () => patch(`/components/${component.id}`, changes),
      COMPONENT_FIELDS,
    );
    if (done) onSaved();
  };
  return (
    <Section title={m.common.edit}>
      {saved && <Alert tone="success">{m.components.updated}</Alert>}
      <Form grid submission={submission} onSubmit={() => void save()} submitLabel={m.common.save}>
        <ComponentFields values={values} onChange={setValues} errors={submission.fields} />
      </Form>
    </Section>
  );
}

function StockMovements({ componentId, version }: { componentId: string; version: number }) {
  const [page, setPage] = useState(1);
  const { state, reload } = useLoaded(
    useCallback(() => {
      void version;
      return get<Page<StockMovement>>(`/components/${componentId}/stock-movements`, { page });
    }, [componentId, page, version]),
  );
  return (
    <Section title={m.components.movements}>
      <Await of={state} reload={reload}>
        {(movements) => (
          <>
            <ResponsiveTable
              caption={m.components.movements}
              rows={movements.data}
              rowKey={(row) => row.id}
              empty={m.components.noMovement}
              columns={[
                {
                  key: 'date',
                  header: m.common.date,
                  render: (row) => formatInstant(row.createdAt),
                },
                {
                  key: 'type',
                  header: m.components.type,
                  render: (row) => m.components.movementTypes[row.type],
                },
                {
                  key: 'delta',
                  header: m.components.change,
                  align: 'right',
                  render: (row) => (row.delta > 0 ? `+${row.delta}` : row.delta),
                },
                {
                  key: 'after',
                  header: m.components.after,
                  align: 'right',
                  render: (row) => row.quantityAfter,
                },
                {
                  key: 'author',
                  header: m.common.author,
                  render: (row) => personLabel(row.author),
                },
              ]}
            />
            <Pagination
              label={m.components.movements}
              page={movements.pagination}
              onChange={setPage}
            />
          </>
        )}
      </Await>
    </Section>
  );
}
