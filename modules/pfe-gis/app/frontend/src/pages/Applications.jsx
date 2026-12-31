import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api.js';
import {
  Avatar,
  Button,
  Card,
  ConfirmDialog,
  Empty,
  ErrorNotice,
  Loading,
  PageHeader,
  Places,
  StatusBadge,
  statusLabel,
} from '../components/ui.jsx';
import { timeAgo } from '../format.js';
import { useToast } from '../toast.jsx';
import { useLoad } from '../useLoad.js';

const FILTERS = ['', 'PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN'];

// UI-4 · Applications: view (US-12), accept or reject (US-13), assign (US-14)
export default function Applications() {
  const { id } = useParams();
  const { data, error, loading, reload } = useLoad(`/teacher/subjects/${id}/applications`);
  const [filter, setFilter] = useState('');
  const [toAssign, setToAssign] = useState(null);
  const toast = useToast();
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function act(application, path, body, message) {
    setBusy(true);
    setActionError(null);
    try {
      await api(`/teacher/applications/${application.id}/${path}`, { method: 'POST', body });
      toast(message);
      await reload();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(false);
      setToAssign(null);
    }
  }

  if (loading && !data) return <Loading />;
  if (error) return <ErrorNotice error={error} />;
  const { subject, applications } = data;
  const count = (status) => applications.filter((a) => !status || a.status === status).length;
  const shown = applications.filter((a) => !filter || a.status === filter);

  return (
    <>
      <PageHeader
        back={{ to: '/teacher/subjects', label: 'My subjects' }}
        title="Applications"
        subtitle={subject.title}
        actions={
          <span className="text-sm font-semibold">
            <Places subject={subject} />
          </span>
        }
      />
      <ErrorNotice error={actionError} />
      {applications.length === 0 ? (
        <Empty title="No application yet">
          Students can see this subject in the catalog. Their applications will appear here.
        </Empty>
      ) : (
        <>
          <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2">
            {FILTERS.filter((f) => !f || count(f) > 0 || f === filter).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className={`min-h-9 rounded-full border px-3.5 text-sm font-semibold ${filter === f ? 'border-primary bg-primary-soft text-primary' : 'border-control bg-surface text-body hover:bg-soft'}`}
              >
                {f ? statusLabel(f) : 'All'}{' '}
                <span className="font-medium tabular-nums opacity-80">{count(f)}</span>
              </button>
            ))}
          </div>
          <ul className="flex flex-col gap-3.5">
            {shown.map((a) => (
              <Card as="li" key={a.id} className="flex flex-wrap items-start gap-x-6 gap-y-4 p-5">
                <div className="flex min-w-0 flex-1 basis-96 gap-3.5">
                  <Avatar name={a.student.name} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <h2 className="font-semibold">{a.student.name}</h2>
                      <StatusBadge status={a.assigned ? 'ASSIGNED' : a.status} />
                    </div>
                    <p className="mt-0.5 text-[13px] text-muted">
                      {a.student.program} {a.student.group} · {a.student.studentId} · applied{' '}
                      {timeAgo(a.date)}
                    </p>
                    <p className="mt-2.5 max-w-[68ch] text-[15px] leading-relaxed text-body">
                      {a.motivation}
                    </p>
                  </div>
                </div>
                {a.status === 'PENDING' && (
                  <div className="flex gap-2.5">
                    <Button
                      kind="danger"
                      disabled={busy}
                      onClick={() =>
                        act(
                          a,
                          'decision',
                          { accept: false },
                          `${a.student.name}’s application was rejected.`,
                        )
                      }
                    >
                      Reject
                    </Button>
                    <Button
                      kind="secondary"
                      disabled={busy || subject.remainingPlaces === 0}
                      title={
                        subject.remainingPlaces === 0 ? 'No place left on this subject' : undefined
                      }
                      onClick={() =>
                        act(
                          a,
                          'decision',
                          { accept: true },
                          `${a.student.name} is accepted. Assign them to make the supervision official.`,
                        )
                      }
                    >
                      Accept
                    </Button>
                  </div>
                )}
                {a.status === 'ACCEPTED' && !a.assigned && (
                  <Button disabled={busy} onClick={() => setToAssign(a)}>
                    Assign
                  </Button>
                )}
              </Card>
            ))}
          </ul>
        </>
      )}
      {toAssign && (
        <ConfirmDialog
          title={`Assign ${toAssign.student.name}?`}
          confirmLabel="Confirm assignment"
          busy={busy}
          onConfirm={() =>
            act(
              toAssign,
              'assign',
              undefined,
              `${toAssign.student.name} is now assigned to this subject.`,
            )
          }
          onCancel={() => setToAssign(null)}
        >
          You become their official supervisor. Their other pending applications are withdrawn
          {subject.remainingPlaces === 1 ? ', and this subject closes because it is full.' : '.'}
        </ConfirmDialog>
      )}
    </>
  );
}
