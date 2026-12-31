import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import DateField from '../components/DateField.jsx';
import Icon from '../components/icons.jsx';
import Select from '../components/Select.jsx';
import {
  Button,
  Card,
  ErrorNotice,
  Field,
  LinkButton,
  Loading,
  Notice,
  PageHeader,
} from '../components/ui.jsx';
import { formatDay } from '../format.js';
import { useToast } from '../toast.jsx';
import { useLoad } from '../useLoad.js';

const BACK = { to: '/admin/files', label: 'PFE files' };
const EMPTY = { date: '', slot: '', room: '', president: '', members: ['', ''], notes: '' };
const MARK = {
  ok: ['check', 'bg-ok-soft text-ok', 'Passed'],
  failed: ['close', 'bg-danger-soft text-danger', 'Blocked'],
  waiting: ['waiting', 'bg-page text-muted', 'To complete'],
};

function tomorrow() {
  const d = new Date(Date.now() + 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// UI-7 · Schedule a defense (US-24). Each choice is checked at once by the
// server: documents, jury, and conflicts (US-25).
export default function ScheduleDefense() {
  const { id } = useParams();
  const { data, error, loading } = useLoad(`/admin/files/${id}/defense`);
  const [form, setForm] = useState(EMPTY);
  const [result, setResult] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const navigate = useNavigate();
  const { date, slot, room, president, members } = form;

  // The notes change nothing to the checks.
  useEffect(() => {
    let current = true;
    setResult((r) => r && { ...r, ok: false }); // nothing can be saved until the new answer
    api('/admin/defenses/check', {
      method: 'POST',
      body: { assignmentId: Number(id), date, slot, room, president, members },
    })
      .then((r) => current && setResult(r))
      .catch((err) => current && setSaveError(err));
    return () => {
      current = false;
    };
  }, [id, date, slot, room, president, members]);

  if (loading && !data) return <Loading />;
  if (error)
    return (
      <>
        <PageHeader back={BACK} title="Schedule a defense" />
        <ErrorNotice error={error} />
      </>
    );
  const { file, rooms, slots, teachers } = data;
  const title = `Schedule ${file.student.name}’s defense`;
  const subtitle = `${file.subject} · supervised by ${file.supervisor.name}`;
  if (!file.complete)
    return (
      <>
        <PageHeader back={BACK} title={title} subtitle={subtitle} />
        <Notice tone="red" title="This file is not complete.">
          Missing: {file.missing.map((m) => `${m.name} (${m.expected})`).join(', ')}.
        </Notice>
      </>
    );

  const set = (key) => (value) => {
    setSaveError(null);
    setForm((f) => ({ ...f, [key]: value }));
  };
  const setMember = (i) => (value) => set('members')(members.map((m, k) => (k === i ? value : m)));
  // A teacher chosen in one list is not proposed in the others.
  const choices = (own) =>
    teachers
      .filter((t) => t.id === own || ![president, ...members].includes(t.id))
      .map((t) => [t.id, t.name]);
  const passed = result?.checks.filter((c) => c.state === 'ok').length ?? 0;

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setSaveError(null);
    try {
      await api('/admin/defenses', { method: 'POST', body: { ...form, assignmentId: Number(id) } });
      toast(`${file.student.name}’s defense is scheduled on ${formatDay(date)} at ${slot}.`);
      navigate('/defenses');
    } catch (err) {
      setSaveError(err);
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader back={BACK} title={title} subtitle={subtitle} />
      <ErrorNotice error={saveError} />
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_360px]">
        <Card as="form" onSubmit={save} className="flex flex-col gap-5 p-5 sm:p-6">
          <h2 className="font-display text-xl font-semibold">Date, room and jury</h2>
          <div className="flex flex-wrap gap-4">
            <DateField label="Date" value={date} min={tomorrow()} onChange={set('date')} />
            <Select
              label="Time"
              all="Choose a time"
              value={slot}
              onChange={set('slot')}
              options={slots.map((s) => [
                s,
                `${s} – ${String(Number(s.slice(0, 2)) + 1).padStart(2, '0')}:00`,
              ])}
            />
          </div>
          <div className="flex flex-wrap gap-4">
            <Select
              label="Room"
              all="Choose a room"
              value={room}
              onChange={set('room')}
              options={rooms}
            />
            <Select
              label="Jury president"
              all="Choose a teacher"
              value={president}
              onChange={set('president')}
              options={choices(president)}
            />
          </div>
          <div className="flex flex-wrap gap-4">
            {members.map((m, i) => (
              <Select
                key={i}
                label={`Member ${i + 1}`}
                all="Choose a teacher"
                value={m}
                onChange={setMember(i)}
                options={choices(m)}
              />
            ))}
          </div>
          <Field
            label="Notes"
            id="notes"
            optional
            textarea
            rows={2}
            value={form.notes}
            onChange={(e) => set('notes')(e.target.value)}
            hint="For the jury and the supervisor. The student does not see them."
          />
          <div className="flex flex-wrap justify-end gap-2.5">
            <LinkButton kind="secondary" to="/admin/files">
              Cancel
            </LinkButton>
            <Button type="submit" disabled={busy || !result?.ok}>
              Schedule defense
            </Button>
          </div>
        </Card>
        <Card as="section" className="p-5 sm:p-6">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-display text-xl font-semibold">Checks</h2>
            {result && (
              <span className="text-sm text-muted">
                {passed} of {result.checks.length} passed
              </span>
            )}
          </div>
          <div role="status">
            {result?.ok && (
              <div className="mt-4 rounded-xl bg-ok-soft px-4 py-3 text-sm font-semibold text-ok">
                No conflict. The defense can be scheduled.
              </div>
            )}
            <ul className="mt-4 flex flex-col gap-3 text-sm">
              {result?.checks.map(({ name, state, text }) => {
                const [icon, tone, label] = MARK[state];
                return (
                  <li key={name} className="flex items-start gap-3 leading-snug">
                    <span
                      className={`flex size-6 shrink-0 items-center justify-center rounded-full ${tone}`}
                    >
                      <Icon name={icon} className="size-3.5" />
                    </span>
                    <span
                      className={`pt-0.5 ${state === 'failed' ? 'font-semibold text-danger' : state === 'waiting' ? 'text-muted' : ''}`}
                    >
                      <span className="sr-only">{label}: </span>
                      {text}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
          {date && result && (
            <div className="mt-5 border-t border-line pt-4">
              <h3 className="text-[13px] font-semibold text-muted">
                Times without conflict that day
              </h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {result.freeSlots.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={s === slot}
                    onClick={() => set('slot')(s)}
                    className={`min-h-9 rounded-lg border px-3 text-sm font-semibold tabular-nums ${s === slot ? 'border-primary bg-primary-soft text-primary' : 'border-control text-body hover:bg-soft'}`}
                  >
                    {s}
                  </button>
                ))}
                {result.freeSlots.length === 0 && (
                  <p className="text-sm text-muted">None. Try another day, room or jury.</p>
                )}
              </div>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
