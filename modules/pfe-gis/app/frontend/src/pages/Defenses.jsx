import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { DownloadButton, UploadButton } from '../components/Documents.jsx';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Empty,
  ErrorNotice,
  LinkButton,
  Loading,
  PageHeader,
  StatusBadge,
} from '../components/ui.jsx';
import { formatDay } from '../format.js';
import { useToast } from '../toast.jsx';
import { useLoad } from '../useLoad.js';

// Defenses: all of them for the administrator, their own for a teacher.
// The president or the administrator closes a defense with its report (US-28).
export default function Defenses() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useLoad('/defenses');
  const [actionError, setActionError] = useState(null);
  const [toHold, setToHold] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  if (loading && !data) return <Loading />;
  if (error) return <ErrorNotice error={error} />;
  const admin = user.role === 'ADMIN_PFE';
  const done = (d) => d.status === 'REPORT_UPLOADED';
  const toClose = (d) =>
    d.status === 'HELD' || new Date(`${d.date}T${d.end}:00+01:00`) <= Date.now(); // Algerian time
  const groups = [
    ['Waiting for the report', data.filter((d) => !done(d) && toClose(d))],
    ['Coming up', data.filter((d) => !done(d) && !toClose(d))],
    ['Finished', data.filter(done).reverse()],
  ].filter(([, list]) => list.length > 0);

  async function hold() {
    setBusy(true);
    setActionError(null);
    try {
      await api(`/defenses/${toHold.id}/hold`, { method: 'POST' });
      toast('The defense is marked as held. You can now upload its report.');
      await reload();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(false);
      setToHold(null);
    }
  }

  return (
    <>
      <PageHeader
        title="Defenses"
        subtitle={
          admin
            ? 'Every scheduled defense, with its jury and its report.'
            : 'The defenses of your juries and of the students you supervise.'
        }
      />
      <ErrorNotice error={actionError} />
      {data.length === 0 && (
        <Empty
          title="No defense yet"
          action={admin && <LinkButton to="/admin/files">See the PFE files</LinkButton>}
        >
          {admin
            ? 'Schedule a defense once the 3 documents of a student are uploaded.'
            : 'You will find here the defenses where you are on the jury or supervise the student.'}
        </Empty>
      )}
      {groups.map(([title, list]) => (
        <section key={title}>
          <h2 className="mb-2.5 text-sm font-semibold text-muted">
            {title} <span className="tabular-nums">({list.length})</span>
          </h2>
          <ul className="flex flex-col gap-3.5">
            {list.map((d) => (
              <Card as="li" key={d.id} className="flex flex-wrap items-start gap-x-8 gap-y-4 p-5">
                <div className="w-56 shrink-0">
                  <div className="font-semibold">{formatDay(d.date)}</div>
                  <div className="mt-0.5 text-sm tabular-nums text-body">
                    {d.slot} – {d.end}
                  </div>
                  <div className="text-sm text-body">{d.room}</div>
                </div>
                <div className="min-w-0 flex-1 basis-80">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <h3 className="font-semibold">{d.student.name}</h3>
                    <StatusBadge status={d.status} />
                    {!admin && (
                      <Badge>
                        {d.supervisor.id === user.id
                          ? 'You supervise'
                          : d.jury[0].id === user.id
                            ? 'You preside'
                            : 'You are on the jury'}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-0.5 text-sm text-body">{d.subject}</p>
                  <dl className="mt-2.5 grid gap-x-3 gap-y-0.5 text-[13px] sm:grid-cols-[auto_1fr]">
                    <dt className="text-muted">Supervisor</dt>
                    <dd>{d.supervisor.name}</dd>
                    <dt className="text-muted">Jury</dt>
                    <dd>
                      {d.jury.map((j) => j.name + (j.president ? ' (president)' : '')).join(', ')}
                    </dd>
                    {d.notes && (
                      <>
                        <dt className="text-muted">Notes</dt>
                        <dd className="whitespace-pre-line">{d.notes}</dd>
                      </>
                    )}
                  </dl>
                  <div className="mt-1.5 flex flex-wrap gap-x-5">
                    {d.documents.map((x) => (
                      <DownloadButton
                        key={x.id}
                        document={x}
                        label={
                          {
                            AUTHORIZATION: 'Authorization',
                            THESIS: 'Thesis',
                            PLAGIARISM: 'Plagiarism report',
                            DEFENSE_REPORT: 'Defense report',
                          }[x.type]
                        }
                        onError={setActionError}
                      />
                    ))}
                  </div>
                </div>
                {d.canHold && <Button onClick={() => setToHold(d)}>Mark as held</Button>}
                {d.canUploadReport && (
                  <UploadButton
                    path={`/defenses/${d.id}/report`}
                    label={done(d) ? 'Replace the report' : 'Upload the report'}
                    name={d.student.name}
                    kind={done(d) ? 'secondary' : 'primary'}
                    onError={setActionError}
                    onDone={async () => {
                      toast(`The report of ${d.student.name}’s defense is uploaded.`);
                      await reload();
                    }}
                  />
                )}
              </Card>
            ))}
          </ul>
        </section>
      ))}
      {toHold && (
        <ConfirmDialog
          title={`Did ${toHold.student.name}’s defense take place?`}
          confirmLabel="Mark as held"
          busy={busy}
          onConfirm={hold}
          onCancel={() => setToHold(null)}
        >
          This cannot be undone. You then upload the signed report as a PDF.
        </ConfirmDialog>
      )}
    </>
  );
}
