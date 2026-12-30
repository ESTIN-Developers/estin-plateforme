'use client';

import { useCallback, useState } from 'react';
import { Alert, Button, PageHeader, TextField, type ModulePageProps } from '@estin/shell-ui';
import { get, post } from '../api';
import { RequestBadge } from '../components/badges';
import {
  COMPONENT_FIELDS,
  ComponentFields,
  componentBody,
  emptyComponent,
  toNumber,
} from '../components/component-fields';
import { EQUIPMENT_FIELDS, EquipmentFields, emptyEquipment } from '../components/equipment-fields';
import { RequestSteps } from '../components/request-steps';
import { SearchSelect } from '../components/search-select';
import { formatDay, personLabel } from '../format';
import { useLoaded, useSubmission } from '../hooks';
import { fill, m } from '../i18n';
import { useMe } from '../lab/lab-frame';
import { paths } from '../paths';
import type { Component, SupplyRequest } from '../types';
import { Await, Facts, Form, Section, Select, TextArea, css } from '../ui';

/** Une demande : avancement (E13), décision (E12), étapes suivantes et ajout à l'inventaire. */
export function RequestPage({ params }: ModulePageProps) {
  const id = params.id ?? '';
  const me = useMe();
  const { state, reload } = useLoaded(
    useCallback(() => get<SupplyRequest>(`/requests/${id}`), [id]),
  );
  const [notice, setNotice] = useState<string>();
  const done = (message: string) => {
    setNotice(message);
    reload();
  };
  return (
    <Await of={state} reload={reload}>
      {(request) => (
        <>
          <PageHeader title={request.designation} description={m.requests.types[request.type]} />
          {notice && <Alert tone="success">{notice}</Alert>}
          <div className={css.panel}>
            <RequestSteps request={request} />
          </div>
          <div className={css.panel}>
            <Facts
              items={[
                [m.common.status, <RequestBadge key="status" status={request.status} />],
                [m.requests.requester, personLabel(request.requester)],
                [m.common.date, formatDay(request.createdAt)],
                [m.requests.quantity, request.quantity],
                [
                  m.requests.justification,
                  <span key="justification" className={css.preserve}>
                    {request.justification}
                  </span>,
                ],
                ...(request.decisionReason
                  ? [[m.requests.reason, request.decisionReason] as [string, string]]
                  : []),
              ]}
            />
          </div>
          {request.integrations.length > 0 && (
            <Section title={m.requests.integrated}>
              <ul className={css.plainList}>
                {request.integrations.map((added) => (
                  <li key={added.at}>
                    {formatDay(added.at)} · {added.quantity} ×{' '}
                    {added.equipment && (
                      <a href={paths.equipmentItem(added.equipment.id)}>
                        {added.equipment.reference}
                      </a>
                    )}
                    {added.component && (
                      <a href={paths.component(added.component.id)}>{added.component.name}</a>
                    )}
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {me.can('decideRequests') && (
            <NextStep
              key={`${request.status}-${request.integratedQuantity}`}
              request={request}
              onDone={done}
            />
          )}
        </>
      )}
    </Await>
  );
}

function NextStep({
  request,
  onDone,
}: {
  request: SupplyRequest;
  onDone: (message: string) => void;
}) {
  if (request.status === 'pending') return <Decision request={request} onDone={onDone} />;
  if (request.status === 'approved') {
    return <Move request={request} step="processing" label={m.requests.start} onDone={onDone} />;
  }
  if (request.status === 'in_progress') {
    return <Move request={request} step="delivery" label={m.requests.deliver} onDone={onDone} />;
  }
  if (request.status === 'delivered' && request.integratedQuantity < request.quantity) {
    return <Integration request={request} onDone={onDone} />;
  }
  return null;
}

function Decision({
  request,
  onDone,
}: {
  request: SupplyRequest;
  onDone: (message: string) => void;
}) {
  const [reason, setReason] = useState('');
  const submission = useSubmission();
  const decide = async (decision: 'validation' | 'refusal') => {
    const sent = await submission.run(
      () => post(`/requests/${request.id}/${decision}`, { reason }),
      ['reason'],
    );
    if (sent) onDone(m.requests.decided);
  };
  return (
    <section className={css.panel}>
      <Form
        submission={submission}
        onSubmit={() => void decide('validation')}
        submitLabel={m.requests.approve}
        secondary={
          <Button
            variant="danger"
            disabled={submission.busy}
            onClick={() => void decide('refusal')}
          >
            {m.requests.refuse}
          </Button>
        }
      >
        <TextArea
          label={m.requests.reason}
          name="reason"
          hint={m.requests.reasonHint}
          maxLength={1000}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          error={submission.fields.reason}
        />
      </Form>
    </section>
  );
}

function Move({
  request,
  step,
  label,
  onDone,
}: {
  request: SupplyRequest;
  step: 'processing' | 'delivery';
  label: string;
  onDone: (message: string) => void;
}) {
  const submission = useSubmission();
  const move = async () => {
    if (await submission.run(() => post(`/requests/${request.id}/${step}`))) {
      onDone(m.requests.decided);
    }
  };
  return (
    <>
      {submission.message && <Alert tone="error">{submission.message}</Alert>}
      <Button loading={submission.busy} onClick={() => void move()}>
        {label}
      </Button>
    </>
  );
}

type Target = 'equipment' | 'existing_component' | 'new_component';

/** Demande livrée : ajoute l'article au matériel ou au stock, sans ressaisir la désignation. */
function Integration({
  request,
  onDone,
}: {
  request: SupplyRequest;
  onDone: (message: string) => void;
}) {
  const remaining = request.quantity - request.integratedQuantity;
  const [target, setTarget] = useState<Target>(
    request.type === 'restocking' ? 'existing_component' : 'equipment',
  );
  const [equipment, setEquipment] = useState(emptyEquipment(request.designation));
  const [created, setCreated] = useState(() =>
    emptyComponent(request.designation, String(remaining)),
  );
  const [existing, setExisting] = useState<Component>();
  const [quantity, setQuantity] = useState(String(remaining));
  const submission = useSubmission();

  const send = async () => {
    const body = {
      equipment: { target, ...equipment },
      new_component: { target, ...componentBody(created) },
      existing_component: {
        target,
        componentId: existing?.id ?? null,
        quantity: toNumber(quantity),
      },
    }[target];
    const known = {
      equipment: EQUIPMENT_FIELDS,
      new_component: COMPONENT_FIELDS,
      existing_component: ['componentId', 'quantity'],
    }[target];
    if (await submission.run(() => post(`/requests/${request.id}/integration`, body), known)) {
      onDone(m.requests.integratedDone);
    }
  };

  return (
    <Section title={m.requests.integrate}>
      <p>{fill(m.requests.integrateHint, { remaining, quantity: request.quantity })}</p>
      <Select
        label={m.requests.target}
        name="target"
        options={[
          { value: 'equipment', label: m.requests.targetEquipment },
          { value: 'existing_component', label: m.requests.targetExisting },
          { value: 'new_component', label: m.requests.targetNew },
        ]}
        value={target}
        onChange={(event) => setTarget(event.target.value as Target)}
      />
      <Form
        grid={target !== 'existing_component'}
        submission={submission}
        onSubmit={() => void send()}
        submitLabel={target === 'equipment' ? m.requests.toEquipment : m.requests.toComponent}
      >
        {target === 'equipment' && (
          <EquipmentFields values={equipment} onChange={setEquipment} errors={submission.fields} />
        )}
        {target === 'new_component' && (
          <ComponentFields values={created} onChange={setCreated} errors={submission.fields} />
        )}
        {target === 'existing_component' && (
          <>
            <SearchSelect<Component>
              label={m.loans.component}
              name="componentId"
              path="/components"
              toLabel={(item) => fill(m.loans.choices, { name: item.name, count: item.quantity })}
              value={existing}
              onChange={setExisting}
              error={submission.fields.componentId}
            />
            <TextField
              label={m.requests.quantity}
              name="quantity"
              type="number"
              min={1}
              max={remaining}
              required
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              {...(submission.fields.quantity && { error: submission.fields.quantity })}
            />
          </>
        )}
      </Form>
    </Section>
  );
}
