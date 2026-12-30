'use client';

import { useCallback, useState } from 'react';
import { Alert, Button, PageHeader, TextField } from '@estin/shell-ui';
import { get, patch, post } from '../api';
import { formatDay, personLabel } from '../format';
import { useLoaded, useSubmission } from '../hooks';
import { fill, m } from '../i18n';
import type { LabRole, Member, Page, Person } from '../types';
import { Await, Badge, Form, Pagination, ResponsiveTable, Select, css } from '../ui';

const roleOptions = Object.entries(m.labRoles).map(([value, label]) => ({ value, label }));

/** E3 : membres du laboratoire (US02). Les comptes et mots de passe relèvent de la plateforme. */
export function MembersPage() {
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState<string>();
  const { state, reload } = useLoaded(
    useCallback(() => get<Page<Member>>('/members', { page }), [page]),
  );
  const update = useSubmission();

  const change = async (member: Member, body: { role?: LabRole; active?: boolean }) => {
    setNotice(undefined);
    if (await update.run(() => patch(`/members/${member.person.id}`, body))) {
      setNotice(fill(m.members.updated, { name: personLabel(member.person) }));
    }
    reload();
  };
  const toggle = (member: Member) => {
    const name = personLabel(member.person);
    if (member.active && !window.confirm(fill(m.members.confirmDeactivate, { name }))) return;
    void change(member, { active: !member.active });
  };

  return (
    <>
      <PageHeader title={m.members.title} description={m.members.description} />
      {notice && <Alert tone="success">{notice}</Alert>}
      {update.message && <Alert tone="error">{update.message}</Alert>}
      <Await of={state} reload={reload}>
        {(members) => (
          <>
            <ResponsiveTable
              caption={m.members.title}
              rows={members.data}
              rowKey={(member) => member.person.id}
              empty={m.members.empty}
              columns={[
                {
                  key: 'person',
                  header: m.members.person,
                  card: 'title',
                  render: (member) => personLabel(member.person),
                },
                {
                  key: 'id',
                  header: m.members.identifier,
                  render: (member) => member.person.id,
                },
                {
                  key: 'role',
                  header: m.members.role,
                  render: (member) => (
                    <select
                      className="ds-field__input"
                      aria-label={fill(m.members.roleOf, { name: personLabel(member.person) })}
                      value={member.role}
                      disabled={update.busy}
                      onChange={(event) =>
                        void change(member, { role: event.target.value as LabRole })
                      }
                    >
                      {roleOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  ),
                },
                {
                  key: 'active',
                  header: m.common.status,
                  render: (member) => (
                    <Badge tone={member.active ? 'success' : 'neutral'}>
                      {member.active ? m.members.active : m.members.inactive}
                    </Badge>
                  ),
                },
                {
                  key: 'createdAt',
                  header: m.members.since,
                  render: (member) => formatDay(member.createdAt),
                },
                {
                  key: 'actions',
                  header: m.common.actions,
                  card: 'actions',
                  render: (member) => (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={update.busy}
                      onClick={() => toggle(member)}
                    >
                      {member.active ? m.members.deactivate : m.members.reactivate}
                    </Button>
                  ),
                },
              ]}
            />
            <Pagination page={members.pagination} onChange={setPage} />
          </>
        )}
      </Await>
      <AddMember
        onAdded={(member) => {
          setNotice(fill(m.members.added, { name: personLabel(member.person) }));
          reload();
        }}
      />
    </>
  );
}

function AddMember({ onAdded }: { onAdded: (member: Member) => void }) {
  const [personId, setPersonId] = useState('');
  const [role, setRole] = useState('');
  const [checked, setChecked] = useState<{ person: Person; status: keyof typeof tones }>();
  const submission = useSubmission();

  const check = () =>
    submission.run(
      async () => setChecked(await get(`/people/${encodeURIComponent(personId.trim() || '-')}`)),
      ['personId'],
    );
  const submit = async () => {
    const added = await submission.run(
      async () => onAdded(await post<Member>('/members', { personId, role })),
      ['personId', 'role'],
    );
    if (added) {
      setPersonId('');
      setRole('');
      setChecked(undefined);
    }
  };

  return (
    <section className={css.panel}>
      <h2>{m.members.add}</h2>
      <Form
        submission={submission}
        onSubmit={() => void submit()}
        submitLabel={m.members.add}
        secondary={
          <Button variant="secondary" disabled={submission.busy} onClick={() => void check()}>
            {m.members.check}
          </Button>
        }
      >
        <TextField
          label={m.members.identifier}
          name="personId"
          hint={m.members.identifierHint}
          required
          autoComplete="off"
          value={personId}
          onChange={(event) => {
            setPersonId(event.target.value);
            setChecked(undefined);
          }}
          {...(submission.fields.personId && { error: submission.fields.personId })}
        />
        {checked && (
          <Alert tone={tones[checked.status]}>
            {fill(m.members[checked.status], { name: personLabel(checked.person) })}
          </Alert>
        )}
        <Select
          label={m.members.role}
          name="role"
          required
          placeholder={m.common.choose}
          options={roleOptions}
          value={role}
          onChange={(event) => setRole(event.target.value)}
          error={submission.fields.role}
        />
      </Form>
    </section>
  );
}

const tones = { found: 'success', unknown: 'warning', unavailable: 'warning' } as const;
