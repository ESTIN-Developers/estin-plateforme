'use client';

import { useCallback, useState } from 'react';
import { PageHeader } from '@estin/shell-ui';
import { get, post } from '../api';
import { AnomalyBadge, StateBadge, optionsOf } from '../components/badges';
import { Notice } from '../components/notice';
import { SearchSelect } from '../components/search-select';
import { formatDay, personLabel } from '../format';
import { useLoaded, useSearchParam, useSubmission } from '../hooks';
import { m } from '../i18n';
import { useMe } from '../lab/lab-frame';
import { goTo } from '../navigate';
import { paths } from '../paths';
import type { Anomaly, AnomalyStatus, Equipment, Page } from '../types';
import { Await, Form, LinkButton, Pagination, ResponsiveTable, Select, TextArea } from '../ui';

/** Anomalies du laboratoire pour les responsables ; ses propres signalements pour les autres. */
export function MaintenancePage() {
  const me = useMe();
  const lead = me.can('manageMaintenance');
  const [status, setStatus] = useState<AnomalyStatus | ''>('');
  const [page, setPage] = useState(1);
  const { state, reload } = useLoaded(
    useCallback(
      () => get<Page<Anomaly>>(lead ? '/anomalies' : '/anomalies/mine', { status, page }),
      [lead, status, page],
    ),
  );
  const title = lead ? m.maintenance.title : m.maintenance.myTitle;
  return (
    <>
      <PageHeader
        title={title}
        actions={
          <>
            {lead && <LinkButton href={paths.preventive}>{m.maintenance.preventive}</LinkButton>}
            <LinkButton href={paths.reportAnomaly} variant="primary">
              {m.maintenance.reportTitle}
            </LinkButton>
          </>
        }
      />
      <Notice messages={{ sent: m.maintenance.sent }} />
      <Select
        label={m.common.status}
        name="status"
        placeholder={m.common.all}
        options={optionsOf(m.maintenance.statuses)}
        value={status}
        onChange={(event) => {
          setStatus(event.target.value as AnomalyStatus | '');
          setPage(1);
        }}
      />
      <Await of={state} reload={reload}>
        {(anomalies) => (
          <>
            <ResponsiveTable
              caption={title}
              rows={anomalies.data}
              rowKey={(row) => row.id}
              empty={lead || status ? m.maintenance.noAnomaly : m.maintenance.noneMine}
              columns={[
                {
                  key: 'equipment',
                  header: m.maintenance.equipment,
                  card: 'title',
                  render: (row) => (
                    <a href={paths.anomaly(row.id)}>
                      {row.equipment.designation} · {row.equipment.reference}
                    </a>
                  ),
                },
                {
                  key: 'status',
                  header: m.common.status,
                  render: (row) => <AnomalyBadge status={row.status} />,
                },
                {
                  key: 'date',
                  header: m.maintenance.reportedOn,
                  render: (row) => formatDay(row.createdAt),
                },
                {
                  key: 'reporter',
                  header: m.maintenance.reporter,
                  render: (row) => personLabel(row.reporter),
                },
                {
                  key: 'state',
                  header: m.equipment.state,
                  render: (row) => <StateBadge state={row.equipment.state} />,
                },
              ]}
            />
            <Pagination page={anomalies.pagination} onChange={setPage} />
          </>
        )}
      </Await>
    </>
  );
}

/** E10 : signaler une anomalie, depuis le menu ou une fiche (`?equipement=…`) (US11). */
export function ReportAnomalyPage() {
  const preselected = useSearchParam('equipement');
  const { state } = useLoaded(
    useCallback(
      async () => (preselected ? get<Equipment>(`/equipment/${preselected}`) : undefined),
      [preselected],
    ),
  );
  const initial = state.status === 'ready' ? state.data : undefined;
  const [picked, setPicked] = useState<Equipment | null>();
  const equipment = picked === undefined ? initial : (picked ?? undefined);
  const [description, setDescription] = useState('');
  const submission = useSubmission();
  const send = () =>
    submission.run(async () => {
      await post('/anomalies', { equipmentId: equipment?.id ?? null, description });
      goTo(paths.maintenance, 'sent');
    }, ['equipmentId', 'description']);
  return (
    <>
      <PageHeader title={m.maintenance.reportTitle} />
      <Form submission={submission} onSubmit={() => void send()} submitLabel={m.maintenance.send}>
        <SearchSelect<Equipment>
          label={m.maintenance.equipment}
          name="equipmentId"
          path="/equipment"
          toLabel={(item) => `${item.designation} · ${item.reference}`}
          value={equipment}
          initial={initial}
          onChange={(item) => setPicked(item ?? null)}
          error={submission.fields.equipmentId}
        />
        <TextArea
          label={m.maintenance.description}
          name="description"
          hint={m.maintenance.automatic}
          required
          maxLength={2000}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          error={submission.fields.description}
        />
      </Form>
    </>
  );
}
