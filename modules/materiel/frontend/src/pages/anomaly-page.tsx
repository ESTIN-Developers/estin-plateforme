'use client';

import { useCallback, useState } from 'react';
import { Alert, PageHeader, TextField, type ModulePageProps } from '@estin/shell-ui';
import { get, post } from '../api';
import { AnomalyBadge, StateBadge, optionsOf } from '../components/badges';
import { InterventionList } from '../components/intervention-list';
import { NONE, formatInstant, personLabel, todayInput } from '../format';
import { useLoaded, useSubmission } from '../hooks';
import { m } from '../i18n';
import { useMe } from '../lab/lab-frame';
import { paths } from '../paths';
import type { Anomaly, Person } from '../types';
import { Await, Facts, Form, Section, Select, TextArea, css } from '../ui';

/** Une anomalie : suivi pour son auteur ; prise en charge, interventions, résolution pour un responsable. */
export function AnomalyPage({ params }: ModulePageProps) {
  const id = params.id ?? '';
  const me = useMe();
  const { state, reload } = useLoaded(useCallback(() => get<Anomaly>(`/anomalies/${id}`), [id]));
  const [notice, setNotice] = useState<string>();
  const [version, setVersion] = useState(0);
  const done = (message: string) => {
    setNotice(message);
    setVersion(version + 1);
    reload();
  };
  const step = (person: Person | null, at: string | null) =>
    person && at ? `${formatInstant(at)} · ${personLabel(person)}` : NONE;
  return (
    <Await of={state} reload={reload}>
      {(anomaly) => (
        <>
          <PageHeader
            title={`${m.maintenance.anomaly} · ${anomaly.equipment.reference}`}
            description={anomaly.equipment.designation}
          />
          {notice && <Alert tone="success">{notice}</Alert>}
          <div className={css.panel}>
            <Facts
              items={[
                [m.common.status, <AnomalyBadge key="status" status={anomaly.status} />],
                [
                  m.maintenance.equipment,
                  <a key="equipment" href={paths.equipmentItem(anomaly.equipment.id)}>
                    {anomaly.equipment.designation} · {anomaly.equipment.reference}
                  </a>,
                ],
                [m.equipment.state, <StateBadge key="state" state={anomaly.equipment.state} />],
                [
                  m.maintenance.description,
                  <span key="description" className={css.preserve}>
                    {anomaly.description}
                  </span>,
                ],
                [m.maintenance.statuses.reported, step(anomaly.reporter, anomaly.createdAt)],
                [m.maintenance.handledBy, step(anomaly.handledBy, anomaly.handledAt)],
                [m.maintenance.resolvedBy, step(anomaly.resolvedBy, anomaly.resolvedAt)],
                ...(anomaly.resolution
                  ? [[m.maintenance.resolution, anomaly.resolution] as [string, string]]
                  : []),
              ]}
            />
          </div>
          {me.can('manageMaintenance') && (
            <>
              {anomaly.status === 'reported' && <Handle anomaly={anomaly} onDone={done} />}
              {anomaly.status === 'in_progress' && <Resolve anomaly={anomaly} onDone={done} />}
              <Section title={m.equipment.interventions}>
                <InterventionList anomalyId={id} version={version} />
              </Section>
              {anomaly.status !== 'resolved' && (
                <Intervene key={version} anomaly={anomaly} onDone={done} />
              )}
            </>
          )}
        </>
      )}
    </Await>
  );
}

interface StepProps {
  anomaly: Anomaly;
  onDone: (message: string) => void;
}

function Handle({ anomaly, onDone }: StepProps) {
  const [state, setState] = useState('broken');
  const submission = useSubmission();
  const send = async () => {
    if (await submission.run(() => post(`/anomalies/${anomaly.id}/handling`, { state }))) {
      onDone(m.maintenance.handled);
    }
  };
  return (
    <section className={css.panel}>
      <h2>{m.maintenance.handle}</h2>
      <Form submission={submission} onSubmit={() => void send()} submitLabel={m.maintenance.handle}>
        <Select
          label={m.maintenance.handleState}
          name="state"
          options={[
            { value: 'broken', label: m.equipment.states.broken },
            { value: 'under_maintenance', label: m.equipment.states.under_maintenance },
          ]}
          value={state}
          onChange={(event) => setState(event.target.value)}
          error={submission.fields.state}
        />
      </Form>
    </section>
  );
}

function Resolve({ anomaly, onDone }: StepProps) {
  const [resolution, setResolution] = useState('');
  const submission = useSubmission();
  const send = async () => {
    const sent = await submission.run(
      () => post(`/anomalies/${anomaly.id}/resolution`, { resolution }),
      ['resolution'],
    );
    if (sent) onDone(m.maintenance.resolved);
  };
  return (
    <section className={css.panel}>
      <h2>{m.maintenance.resolve}</h2>
      <Form
        submission={submission}
        onSubmit={() => void send()}
        submitLabel={m.maintenance.resolve}
      >
        <TextArea
          label={m.maintenance.resolution}
          name="resolution"
          required
          maxLength={2000}
          value={resolution}
          onChange={(event) => setResolution(event.target.value)}
          error={submission.fields.resolution}
        />
      </Form>
    </section>
  );
}

const loadMembers = () => get<Person[]>('/assignable-members');
const FIELDS = ['type', 'performedOn', 'description', 'technicianId', 'provider', 'equipmentState'];

function Intervene({ anomaly, onDone }: StepProps) {
  const { state } = useLoaded(loadMembers);
  const members = state.status === 'ready' ? state.data : [];
  const [external, setExternal] = useState(false);
  const [values, setValues] = useState({
    type: '',
    performedOn: todayInput(),
    description: '',
    technicianId: '',
    provider: '',
    equipmentState: '',
  });
  const submission = useSubmission();
  const { fields } = submission;
  const set = (name: keyof typeof values) => (event: { target: { value: string } }) =>
    setValues({ ...values, [name]: event.target.value });
  const send = async () => {
    const sent = await submission.run(
      () =>
        post('/interventions', {
          ...values,
          equipmentId: anomaly.equipment.id,
          anomalyId: anomaly.id,
          technicianId: external ? null : values.technicianId,
          provider: external ? values.provider : null,
        }),
      FIELDS,
    );
    if (sent) onDone(m.maintenance.interventionSaved);
  };
  // « Intervenant obligatoire » revient toujours sur `technicianId`, même côté organisme.
  const missing = fields.provider ?? fields.technicianId;
  return (
    <Section title={m.maintenance.interventionTitle}>
      <Form
        grid
        submission={submission}
        onSubmit={() => void send()}
        submitLabel={m.maintenance.saveIntervention}
      >
        <Select
          label={m.maintenance.interventionType}
          name="type"
          required
          placeholder={m.common.choose}
          options={optionsOf(m.maintenance.types)}
          value={values.type}
          onChange={set('type')}
          error={fields.type}
        />
        <TextField
          label={m.maintenance.performedOn}
          name="performedOn"
          type="date"
          required
          max={todayInput()}
          value={values.performedOn}
          onChange={set('performedOn')}
          {...(fields.performedOn && { error: fields.performedOn })}
        />
        <Select
          label={m.maintenance.technicianKind}
          name="technicianKind"
          options={[
            { value: 'member', label: m.maintenance.byMember },
            { value: 'provider', label: m.maintenance.byProvider },
          ]}
          value={external ? 'provider' : 'member'}
          onChange={(event) => setExternal(event.target.value === 'provider')}
        />
        {external ? (
          <TextField
            label={m.maintenance.provider}
            name="provider"
            hint={m.maintenance.providerHint}
            required
            maxLength={150}
            value={values.provider}
            onChange={set('provider')}
            {...(missing && { error: missing })}
          />
        ) : (
          <Select
            label={m.maintenance.technician}
            name="technicianId"
            required
            placeholder={m.common.choose}
            options={members.map((member) => ({ value: member.id, label: personLabel(member) }))}
            value={values.technicianId}
            onChange={set('technicianId')}
            error={missing}
          />
        )}
        <TextArea
          label={m.maintenance.description}
          name="description"
          required
          maxLength={2000}
          value={values.description}
          onChange={set('description')}
          error={fields.description}
        />
        <Select
          label={m.maintenance.equipmentState}
          name="equipmentState"
          placeholder={m.maintenance.unchanged}
          options={[
            { value: 'broken', label: m.equipment.states.broken },
            { value: 'under_maintenance', label: m.equipment.states.under_maintenance },
            { value: 'operational', label: m.maintenance.operational },
          ]}
          value={values.equipmentState}
          onChange={set('equipmentState')}
          error={fields.equipmentState}
        />
      </Form>
    </Section>
  );
}
