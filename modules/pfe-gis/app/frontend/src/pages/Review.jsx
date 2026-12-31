import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import Select from '../components/Select.jsx';
import {
  Button,
  Card,
  Empty,
  ErrorNotice,
  Field,
  LinkButton,
  Loading,
  PageHeader,
  StatusBadge,
  SubjectSheet,
} from '../components/ui.jsx';
import { plural, timeAgo } from '../format.js';
import { useToast } from '../toast.jsx';
import { useLoad } from '../useLoad.js';
import { useUnsaved } from '../useUnsaved.jsx';

const DONE = {
  validate: 'was validated. Students can now apply.',
  reject: 'was rejected.',
  changes: 'was sent back to the teacher for changes.',
};
const unique = (values) => [...new Set(values.filter(Boolean))].sort();

// UI-2 · Subjects to review (US-06)
export default function Review() {
  const { id } = useParams();
  const { data: subjects, error, loading, reload } = useLoad('/admin/subjects/review');
  const [teacher, setTeacher] = useState('');
  const [domain, setDomain] = useState('');

  if (loading && !subjects) return <Loading />;
  if (error) return <ErrorNotice error={error} />;
  const shown = subjects.filter(
    (s) => (!teacher || s.supervisor.name === teacher) && (!domain || s.domain === domain),
  );

  return (
    <>
      <PageHeader
        title="Subjects to review"
        subtitle={
          subjects.length
            ? `${plural(subjects.length, 'subject is', 'subjects are')} waiting for a decision, oldest first.`
            : 'Validate subjects before students can see them.'
        }
      />
      {subjects.length === 0 ? (
        <Empty
          title="Nothing to review"
          action={
            <LinkButton kind="secondary" to="/catalog">
              Open the catalog
            </LinkButton>
          }
        >
          Every submitted subject has a decision. New ones appear here when teachers submit them.
        </Empty>
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-[340px_1fr]">
          <Card className={id ? 'hidden xl:block' : ''}>
            <div className="grid grid-cols-2 gap-3 rounded-t-[13px] border-b border-line bg-soft p-4">
              <Select
                label="Teacher"
                all="All"
                value={teacher}
                onChange={setTeacher}
                options={unique(subjects.map((s) => s.supervisor.name))}
              />
              <Select
                label="Domain"
                all="All"
                value={domain}
                onChange={setDomain}
                options={unique(subjects.map((s) => s.domain))}
              />
            </div>
            <ul className="divide-y divide-line [&>li:last-child>a]:rounded-b-[13px]">
              {shown.map((s) => (
                <li key={s.id}>
                  <Link
                    to={`/admin/review/${s.id}`}
                    aria-current={s.id === Number(id) ? 'true' : undefined}
                    className={`flex flex-col gap-1.5 px-4 py-4 focus-visible:-outline-offset-2 ${s.id === Number(id) ? 'bg-soft shadow-[inset_3px_0_0_var(--color-primary)]' : 'hover:bg-soft'}`}
                  >
                    <span className="text-[15px] font-semibold leading-snug">{s.title}</span>
                    <span className="text-[13px] text-muted">
                      {s.supervisor.name} · submitted {timeAgo(s.submittedAt)}
                    </span>
                    <span>
                      <StatusBadge status={s.status} />
                    </span>
                  </Link>
                </li>
              ))}
              {shown.length === 0 && (
                <li className="p-5 text-sm text-muted">No subject matches these filters.</li>
              )}
            </ul>
          </Card>
          {id ? (
            <Decision key={id} id={id} reload={reload} />
          ) : (
            <Card className="hidden border-dashed bg-transparent px-6 py-20 text-center text-[15px] text-muted xl:block">
              Open a subject to read it and decide.
            </Card>
          )}
        </div>
      )}
    </>
  );
}

function Decision({ id, reload }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [subject, setSubject] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const { dialog, allowLeaving } = useUnsaved(reason.trim() !== '');

  // Opening a submitted subject moves it to "Under review" (AC2).
  useEffect(() => {
    api(`/admin/subjects/${id}/open`, { method: 'POST' })
      .then((s) => {
        setSubject(s);
        reload();
      })
      .catch(setError);
  }, [id, reload]);

  async function decide(decision) {
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/subjects/${id}/decision`, { method: 'POST', body: { decision, reason } });
      await reload();
      toast(`“${subject.title}” ${DONE[decision]}`);
      allowLeaving();
      navigate('/admin/review');
    } catch (err) {
      setError(err);
      setBusy(false);
      if (err.details.reason) document.getElementById('reason')?.focus();
    }
  }

  if (!subject) return error ? <ErrorNotice error={error} /> : <Loading />;
  return (
    <Card as="article" className="min-w-0">
      {dialog}
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-6">
        <div className="min-w-0 flex-1 basis-72">
          <Link
            to="/admin/review"
            className="mb-3 inline-block text-sm font-semibold text-primary xl:hidden"
          >
            All subjects to review
          </Link>
          <h2 className="font-display text-[22px] font-semibold leading-snug">{subject.title}</h2>
          <p className="mt-1.5 text-sm text-muted">
            {[
              subject.supervisor.name,
              subject.domain,
              plural(subject.capacity, 'student', 'students'),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <StatusBadge status={subject.status} />
      </header>
      <div className="p-6">
        <SubjectSheet subject={subject} />
      </div>
      {subject.status === 'UNDER_REVIEW' && (
        <form
          className="flex flex-col gap-4 rounded-b-[14px] border-t border-line bg-soft p-6"
          onSubmit={(e) => e.preventDefault()}
        >
          <h3 className="font-display text-lg font-semibold">Decision</h3>
          {error && !error.details.reason && <ErrorNotice error={error} />}
          <Field
            id="reason"
            label="Reason"
            textarea
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            hint="Required to reject or request changes. The teacher will read it."
            error={
              error?.details.reason &&
              'Write a reason first: the teacher needs to know what to change.'
            }
          />
          <div className="flex flex-wrap justify-end gap-2.5">
            <Button kind="danger" disabled={busy} onClick={() => decide('reject')}>
              Reject
            </Button>
            <Button kind="secondary" disabled={busy} onClick={() => decide('changes')}>
              Request changes
            </Button>
            <Button disabled={busy} onClick={() => decide('validate')}>
              Validate
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
