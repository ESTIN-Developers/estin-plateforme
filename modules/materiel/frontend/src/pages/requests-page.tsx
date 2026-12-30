'use client';

import { useCallback, useState } from 'react';
import { PageHeader, TextField } from '@estin/shell-ui';
import { get, post } from '../api';
import { RequestBadge, optionsOf } from '../components/badges';
import { toNumber } from '../components/component-fields';
import { Notice } from '../components/notice';
import { RequestSteps } from '../components/request-steps';
import { formatDay, personLabel } from '../format';
import { useLoaded, useSubmission } from '../hooks';
import { m } from '../i18n';
import { useMe } from '../lab/lab-frame';
import { goTo } from '../navigate';
import { paths } from '../paths';
import type { Page, RequestStatus, SupplyRequest } from '../types';
import { Await, Form, LinkButton, Pagination, ResponsiveTable, Select, TextArea, css } from '../ui';

/** E13 : mes demandes ; la plus récente encore ouverte montre son avancement (US16). */
export function MyRequestsPage() {
  const me = useMe();
  const [page, setPage] = useState(1);
  const { state, reload } = useLoaded(
    useCallback(() => get<Page<SupplyRequest>>('/requests/mine', { page }), [page]),
  );
  return (
    <>
      <PageHeader
        title={m.requests.title}
        actions={
          <>
            {me.can('decideRequests') && (
              <LinkButton href={paths.requestsToProcess}>{m.requests.toProcess}</LinkButton>
            )}
            <LinkButton href={paths.newRequest} variant="primary">
              {m.requests.new}
            </LinkButton>
          </>
        }
      />
      <Notice messages={{ sent: m.requests.sent }} />
      <Await of={state} reload={reload}>
        {(requests) => {
          const current = requests.data.find(
            (request) => !['delivered', 'refused'].includes(request.status),
          );
          return (
            <>
              {current && (
                <section className={css.panel}>
                  <h2>
                    <a href={paths.request(current.id)}>{current.designation}</a>{' '}
                    <RequestBadge status={current.status} />
                  </h2>
                  <RequestSteps request={current} />
                </section>
              )}
              <RequestTable
                caption={m.requests.title}
                requests={requests.data}
                empty={m.requests.empty}
              />
              <Pagination page={requests.pagination} onChange={setPage} />
            </>
          );
        }}
      </Await>
    </>
  );
}

/** E12 : demandes du laboratoire par statut, « en attente » d'abord (US15). */
export function RequestsToProcessPage() {
  const [status, setStatus] = useState<RequestStatus | ''>('pending');
  const [page, setPage] = useState(1);
  const { state, reload } = useLoaded(
    useCallback(() => get<Page<SupplyRequest>>('/requests', { status, page }), [status, page]),
  );
  return (
    <>
      <PageHeader title={m.requests.toProcess} />
      <Select
        label={m.common.status}
        name="status"
        placeholder={m.common.all}
        options={optionsOf(m.requests.statuses)}
        value={status}
        onChange={(event) => {
          setStatus(event.target.value as RequestStatus | '');
          setPage(1);
        }}
      />
      <Await of={state} reload={reload}>
        {(requests) => (
          <>
            <RequestTable
              caption={m.requests.toProcess}
              requests={requests.data}
              empty={m.requests.emptyList}
              withRequester
            />
            <Pagination page={requests.pagination} onChange={setPage} />
          </>
        )}
      </Await>
    </>
  );
}

function RequestTable({
  caption,
  requests,
  empty,
  withRequester = false,
}: {
  caption: string;
  requests: SupplyRequest[];
  empty: string;
  withRequester?: boolean;
}) {
  return (
    <ResponsiveTable
      caption={caption}
      rows={requests}
      rowKey={(row) => row.id}
      empty={empty}
      columns={[
        {
          key: 'designation',
          header: m.requests.designation,
          card: 'title',
          render: (row) => <a href={paths.request(row.id)}>{row.designation}</a>,
        },
        { key: 'type', header: m.requests.type, render: (row) => m.requests.types[row.type] },
        {
          key: 'quantity',
          header: m.requests.quantity,
          align: 'right',
          render: (row) => row.quantity,
        },
        ...(withRequester
          ? [
              {
                key: 'requester',
                header: m.requests.requester,
                render: (row: SupplyRequest) => personLabel(row.requester),
              },
            ]
          : []),
        { key: 'date', header: m.common.date, render: (row) => formatDay(row.createdAt) },
        {
          key: 'status',
          header: m.common.status,
          render: (row) => <RequestBadge status={row.status} />,
        },
      ]}
    />
  );
}

/** E11 : déclarer un besoin (US14). */
export function NewRequestPage() {
  const [values, setValues] = useState({
    type: '',
    designation: '',
    quantity: '1',
    justification: '',
  });
  const submission = useSubmission();
  const set = (name: keyof typeof values) => (event: { target: { value: string } }) =>
    setValues({ ...values, [name]: event.target.value });
  const send = () =>
    submission.run(async () => {
      await post('/requests', { ...values, quantity: toNumber(values.quantity) });
      goTo(paths.requests, 'sent');
    }, Object.keys(values));
  const { fields } = submission;
  return (
    <>
      <PageHeader title={m.requests.new} />
      <Form submission={submission} onSubmit={() => void send()} submitLabel={m.requests.send}>
        <Select
          label={m.requests.type}
          name="type"
          required
          placeholder={m.common.choose}
          options={optionsOf(m.requests.types)}
          value={values.type}
          onChange={set('type')}
          error={fields.type}
        />
        <TextField
          label={m.requests.designation}
          name="designation"
          required
          maxLength={150}
          value={values.designation}
          onChange={set('designation')}
          {...(fields.designation && { error: fields.designation })}
        />
        <TextField
          label={m.requests.quantity}
          name="quantity"
          type="number"
          min={1}
          step={1}
          required
          value={values.quantity}
          onChange={set('quantity')}
          {...(fields.quantity && { error: fields.quantity })}
        />
        <TextArea
          label={m.requests.justification}
          name="justification"
          required
          maxLength={2000}
          value={values.justification}
          onChange={set('justification')}
          error={fields.justification}
        />
      </Form>
    </>
  );
}
