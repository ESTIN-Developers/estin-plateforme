'use client';

import { useCallback, useState } from 'react';
import { Alert, Button, PageHeader, TextField } from '@estin/shell-ui';
import { get, patch, post } from '../api';
import { toNumber } from '../components/component-fields';
import { SearchSelect } from '../components/search-select';
import { formatDay, todayInput } from '../format';
import { useLoaded, useSubmission } from '../hooks';
import { fill, m } from '../i18n';
import { paths } from '../paths';
import type { Equipment, MaintenancePlan, Page } from '../types';
import { Await, Badge, Form, Pagination, ResponsiveTable, Section, css } from '../ui';

const DUE = { overdue: 'danger', soon: 'warning', planned: 'info', suspended: 'neutral' } as const;

/** Maintenance préventive : échéance, périodicité, rappel, « effectuée » (US13). */
export function PreventivePage() {
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState<string>();
  const [version, setVersion] = useState(0);
  const { state, reload } = useLoaded(
    useCallback(() => get<Page<MaintenancePlan>>('/maintenance-plans', { page }), [page]),
  );
  const done = (message: string) => {
    setNotice(message);
    setVersion(version + 1);
    reload();
  };
  return (
    <>
      <PageHeader title={m.maintenance.preventive} />
      {notice && <Alert tone="success">{notice}</Alert>}
      <Await of={state} reload={reload}>
        {(plans) => (
          <>
            <ResponsiveTable
              caption={m.maintenance.preventive}
              rows={plans.data}
              rowKey={(row) => row.id}
              empty={m.maintenance.noPlan}
              columns={[
                {
                  key: 'title',
                  header: m.maintenance.planTitle,
                  card: 'title',
                  render: (row) => row.title,
                },
                {
                  key: 'equipment',
                  header: m.maintenance.equipment,
                  render: (row) => (
                    <a href={paths.equipmentItem(row.equipment.id)}>{row.equipment.reference}</a>
                  ),
                },
                {
                  key: 'plannedOn',
                  header: m.maintenance.plannedOn,
                  render: (row) => formatDay(row.plannedOn),
                },
                {
                  key: 'due',
                  header: m.common.status,
                  render: (row) => <Badge tone={DUE[row.due]}>{m.maintenance.due[row.due]}</Badge>,
                },
                {
                  key: 'period',
                  header: m.maintenance.period,
                  render: (row) => fill(m.maintenance.every, { days: row.periodDays }),
                },
                {
                  key: 'last',
                  header: m.maintenance.lastCompleted,
                  render: (row) => formatDay(row.lastCompletedOn),
                },
                {
                  key: 'actions',
                  header: m.common.actions,
                  card: 'actions',
                  render: (row) => <PlanActions key={row.plannedOn} plan={row} onDone={done} />,
                },
              ]}
            />
            <Pagination page={plans.pagination} onChange={setPage} />
          </>
        )}
      </Await>
      <NewPlan key={version} onDone={done} />
    </>
  );
}

function PlanActions({
  plan,
  onDone,
}: {
  plan: MaintenancePlan;
  onDone: (message: string) => void;
}) {
  const [completedOn, setCompletedOn] = useState(todayInput());
  const submission = useSubmission();
  const complete = () =>
    submission.run(async () => {
      const next = await post<MaintenancePlan>(`/maintenance-plans/${plan.id}/completion`, {
        plannedOn: plan.plannedOn,
        completedOn,
      });
      onDone(fill(m.maintenance.completed, { date: formatDay(next.plannedOn) }));
    }, ['completedOn']);
  const toggle = () =>
    submission.run(async () => {
      const next = await patch<MaintenancePlan>(`/maintenance-plans/${plan.id}`, {
        active: !plan.active,
      });
      onDone(`${plan.title} : ${m.maintenance.due[next.due]}.`);
    });
  const problem = submission.fields.completedOn ?? submission.message;
  return (
    <div className={css.stack}>
      <div className={css.inline}>
        {plan.active && (
          <>
            <input
              className="ds-field__input"
              type="date"
              max={todayInput()}
              value={completedOn}
              aria-label={fill(m.maintenance.completeOf, { title: plan.title })}
              aria-invalid={problem ? true : undefined}
              onChange={(event) => setCompletedOn(event.target.value)}
            />
            <Button size="sm" loading={submission.busy} onClick={() => void complete()}>
              {m.maintenance.complete}
            </Button>
          </>
        )}
        <Button size="sm" variant="ghost" disabled={submission.busy} onClick={() => void toggle()}>
          {plan.active ? m.maintenance.suspend : m.maintenance.resume}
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

function NewPlan({ onDone }: { onDone: (message: string) => void }) {
  const [equipment, setEquipment] = useState<Equipment>();
  const [values, setValues] = useState({
    title: '',
    plannedOn: '',
    periodDays: '',
    reminderDays: '7',
  });
  const submission = useSubmission();
  const { fields } = submission;
  const input = (name: keyof typeof values) => ({
    name,
    required: true,
    value: values[name],
    onChange: (event: { target: { value: string } }) =>
      setValues({ ...values, [name]: event.target.value }),
    ...(fields[name] && { error: fields[name] }),
  });
  const save = async () => {
    const saved = await submission.run(
      () =>
        post('/maintenance-plans', {
          ...values,
          equipmentId: equipment?.id ?? null,
          periodDays: toNumber(values.periodDays),
          reminderDays: toNumber(values.reminderDays),
        }),
      ['equipmentId', ...Object.keys(values)],
    );
    if (saved) onDone(m.maintenance.planSaved);
  };
  return (
    <Section title={m.maintenance.newPlan}>
      <Form
        grid
        submission={submission}
        onSubmit={() => void save()}
        submitLabel={m.maintenance.savePlan}
      >
        <SearchSelect<Equipment>
          label={m.maintenance.equipment}
          name="equipmentId"
          path="/equipment"
          toLabel={(item) => `${item.designation} · ${item.reference}`}
          value={equipment}
          onChange={setEquipment}
          error={fields.equipmentId}
        />
        <TextField label={m.maintenance.planTitle} maxLength={150} {...input('title')} />
        <TextField label={m.maintenance.plannedOn} type="date" {...input('plannedOn')} />
        <TextField
          label={m.maintenance.period}
          type="number"
          min={1}
          max={3650}
          {...input('periodDays')}
        />
        <TextField
          label={m.maintenance.reminder}
          type="number"
          min={0}
          max={365}
          {...input('reminderDays')}
        />
      </Form>
    </Section>
  );
}
