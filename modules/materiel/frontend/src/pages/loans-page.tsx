'use client';

import { useCallback, useState } from 'react';
import { Alert, Button, PageHeader, TextField } from '@estin/shell-ui';
import { get, post } from '../api';
import { toNumber } from '../components/component-fields';
import { SearchSelect } from '../components/search-select';
import { formatDay, personLabel } from '../format';
import { useLoaded, useSearchParam, useSubmission } from '../hooks';
import { fill, m } from '../i18n';
import { useMe } from '../lab/lab-frame';
import type { Component, Loan, Page } from '../types';
import { Await, Form, Pagination, ResponsiveTable, Section, css } from '../ui';

/** E9 : emprunter et retourner (US09) ; les responsables voient aussi les emprunts des autres (D4). */
export function LoansPage() {
  const me = useMe();
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState<string>();
  const changed = (message: string) => {
    setNotice(message);
    setVersion(version + 1);
  };
  return (
    <>
      <PageHeader title={m.loans.title} />
      {notice && <Alert tone="success">{notice}</Alert>}
      <div className={css.columns}>
        <Borrow onDone={changed} />
        <LoanList title={m.loans.mine} path="/loans/mine" version={version} onDone={changed} />
      </div>
      {me.can('manageComponents') && (
        <LoanList
          title={m.loans.everyone}
          path="/loans"
          version={version}
          onDone={changed}
          everyone
        />
      )}
    </>
  );
}

function Borrow({ onDone }: { onDone: (message: string) => void }) {
  const preselected = useSearchParam('composant');
  const { state } = useLoaded(
    useCallback(
      async () => (preselected ? get<Component>(`/components/${preselected}`) : undefined),
      [preselected],
    ),
  );
  const initial = state.status === 'ready' ? state.data : undefined;
  const [picked, setPicked] = useState<Component | null>();
  const component = picked === undefined ? initial : (picked ?? undefined);
  const [quantity, setQuantity] = useState('1');
  const [attempt, setAttempt] = useState(0);
  const submission = useSubmission();

  const wanted = toNumber(quantity);
  // Comme sur la maquette E9, l'erreur s'affiche avant l'envoi ; l'API revérifie de toute façon.
  const live =
    wanted === null || !Number.isInteger(wanted) || wanted < 1
      ? m.loans.minimum
      : component && wanted > component.quantity
        ? fill(m.loans.insufficient, { count: component.quantity })
        : undefined;

  const borrow = async () => {
    if (component && live) {
      submission.fail({ quantity: live });
      return;
    }
    const done = await submission.run(
      () => post('/loans', { componentId: component?.id ?? null, quantity: wanted }),
      ['componentId', 'quantity'],
    );
    if (!done) return;
    setPicked(null);
    setQuantity('1');
    setAttempt(attempt + 1);
    onDone(m.loans.borrowed);
  };

  const error = component && live ? live : submission.fields.quantity;
  return (
    <Section title={m.loans.borrowTitle}>
      <Form submission={submission} onSubmit={() => void borrow()} submitLabel={m.loans.confirm}>
        <SearchSelect<Component>
          key={attempt}
          label={m.loans.component}
          name="componentId"
          path="/components"
          toLabel={(item) => fill(m.loans.choices, { name: item.name, count: item.quantity })}
          value={component}
          initial={initial}
          onChange={(item) => setPicked(item ?? null)}
          error={submission.fields.componentId}
        />
        {component && <p>{fill(m.loans.available, { count: component.quantity })}</p>}
        <TextField
          label={m.loans.quantity}
          name="quantity"
          type="number"
          min={1}
          step={1}
          required
          value={quantity}
          onChange={(event) => setQuantity(event.target.value)}
          {...(error && { error })}
        />
      </Form>
    </Section>
  );
}

function LoanList({
  title,
  path,
  version,
  onDone,
  everyone = false,
}: {
  title: string;
  path: string;
  version: number;
  onDone: (message: string) => void;
  everyone?: boolean;
}) {
  const [page, setPage] = useState(1);
  const { state, reload } = useLoaded(
    useCallback(() => {
      void version;
      return get<Page<Loan>>(path, { page });
    }, [path, page, version]),
  );
  return (
    <Section title={title}>
      <Await of={state} reload={reload}>
        {(loans) => (
          <>
            <ResponsiveTable
              caption={title}
              rows={loans.data}
              rowKey={(row) => row.id}
              empty={everyone ? m.loans.noneEveryone : m.loans.noneOpen}
              columns={[
                {
                  key: 'component',
                  header: m.loans.component,
                  card: 'title',
                  render: (row) => row.component.name,
                },
                ...(everyone
                  ? [
                      {
                        key: 'borrower',
                        header: m.loans.borrower,
                        render: (row: Loan) => personLabel(row.borrower),
                      },
                    ]
                  : []),
                {
                  key: 'remaining',
                  header: m.loans.remaining,
                  render: (row) =>
                    fill(m.loans.remainingOf, { remaining: row.remaining, quantity: row.quantity }),
                },
                {
                  key: 'since',
                  header: m.loans.since,
                  render: (row) => formatDay(row.borrowedAt),
                },
                {
                  key: 'return',
                  header: m.common.actions,
                  card: 'actions',
                  render: (row) => (
                    <GiveBack
                      key={row.remaining}
                      loan={row}
                      onDone={() => onDone(m.loans.returned)}
                    />
                  ),
                },
              ]}
            />
            <Pagination label={title} page={loans.pagination} onChange={setPage} />
          </>
        )}
      </Await>
    </Section>
  );
}

function GiveBack({ loan, onDone }: { loan: Loan; onDone: () => void }) {
  const [quantity, setQuantity] = useState(String(loan.remaining));
  const submission = useSubmission();
  const send = async () => {
    const done = await submission.run(
      () => post(`/loans/${loan.id}/returns`, { quantity: toNumber(quantity) }),
      ['quantity'],
    );
    if (done) onDone();
  };
  const problem = submission.fields.quantity ?? submission.message;
  return (
    <div className={css.stack}>
      <div className={css.inline}>
        {loan.remaining > 1 && (
          <input
            className={`ds-field__input ${css.quantity}`}
            type="number"
            min={1}
            max={loan.remaining}
            value={quantity}
            aria-label={fill(m.loans.returnQuantity, { name: loan.component.name })}
            aria-invalid={problem ? true : undefined}
            onChange={(event) => setQuantity(event.target.value)}
          />
        )}
        <Button size="sm" loading={submission.busy} onClick={() => void send()}>
          {m.loans.return}
        </Button>
      </div>
      {problem && (
        <span className="ds-field__error" role="alert">
          {problem}
        </span>
      )}
    </div>
  );
}
