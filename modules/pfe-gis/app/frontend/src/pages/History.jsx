import { Card, Empty, ErrorNotice, Loading, PageHeader, StatusBadge } from '../components/ui.jsx';
import { formatLongDate, formatTime } from '../format.js';
import { useLoad } from '../useLoad.js';

const DECIDED = {
  VALIDATED: 'validated a subject',
  REJECTED: 'rejected a subject',
  CHANGES_REQUESTED: 'requested changes',
};
const ACTIONS = {
  'Subject CREATE': 'wrote a draft',
  'Subject UPDATE': 'edited a subject',
  'Subject DELETE': 'deleted a draft',
  'Subject SUBMIT': 'submitted a subject',
  'Subject REVIEW': 'opened a subject for review',
  'Subject CLOSE': 'filled the last place',
  'Application APPLY': 'applied',
  'Application WITHDRAW': 'withdrew an application',
  'Application AUTO_WITHDRAW': 'caused an automatic withdrawal',
  'Assignment ASSIGN': 'assigned a student',
  'Document UPLOAD_AUTHORIZATION': 'uploaded a defense authorization',
  'Document REPLACE_AUTHORIZATION': 'replaced a defense authorization',
  'Document UPLOAD_THESIS': 'uploaded a thesis',
  'Document REPLACE_THESIS': 'replaced a thesis',
  'Document UPLOAD_PLAGIARISM': 'uploaded a plagiarism report',
  'Document REPLACE_PLAGIARISM': 'replaced a plagiarism report',
  'Document UPLOAD_DEFENSE_REPORT': 'uploaded a defense report',
  'Document REPLACE_DEFENSE_REPORT': 'replaced a defense report',
  'Defense SCHEDULE': 'scheduled a defense',
  'Defense HOLD': 'marked a defense as held',
  'Defense CLOSE': 'closed a defense with its report',
};

function describe(h) {
  if (h.action !== 'DECIDE') return ACTIONS[`${h.entity} ${h.action}`] ?? h.action;
  if (h.entity === 'Subject') return DECIDED[h.newStatus];
  return h.newStatus === 'ACCEPTED' ? 'accepted an application' : 'rejected an application';
}

// History of every change: author, date, status, reason (BR18, US-06 AC5, US-14 AC5)
export default function History() {
  const { data, error, loading } = useLoad('/admin/history');
  if (loading) return <Loading />;
  if (error) return <ErrorNotice error={error} />;
  const days = Map.groupBy(data, (h) => formatLongDate(h.date));

  return (
    <>
      <PageHeader
        title="History"
        subtitle="Every submission, decision, assignment, document and defense, newest first."
      />
      {data.length === 0 && (
        <Empty title="Nothing recorded yet">
          Changes appear here as soon as the campaign starts.
        </Empty>
      )}
      {[...days].map(([day, entries]) => (
        <section key={day}>
          <h2 className="mb-2.5 text-sm font-semibold text-muted">{day}</h2>
          <Card as="ul" className="divide-y divide-line">
            {entries.map((h) => (
              <li
                key={h.id}
                className="flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-3.5 text-sm"
              >
                <time dateTime={h.date} className="w-11 shrink-0 tabular-nums text-muted">
                  {formatTime(h.date)}
                </time>
                <div className="min-w-0 flex-1 basis-72">
                  <strong className="font-semibold">{h.author}</strong> {describe(h)}
                  <div className="mt-0.5 text-[13px] text-muted">{h.label}</div>
                  {h.reason && <div className="mt-1 text-[13px]">Reason: {h.reason}</div>}
                </div>
                {h.newStatus && h.newStatus !== h.oldStatus && <StatusBadge status={h.newStatus} />}
              </li>
            ))}
          </Card>
        </section>
      ))}
    </>
  );
}
