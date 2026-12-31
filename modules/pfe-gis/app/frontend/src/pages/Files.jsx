import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Badge,
  Empty,
  ErrorNotice,
  LinkButton,
  Loading,
  PageHeader,
  StatusBadge,
  Table,
} from '../components/ui.jsx';
import { formatDate, plural } from '../format.js';
import { useLoad } from '../useLoad.js';

const FILTERS = [
  ['', 'All'],
  ['incomplete', 'Incomplete'],
  ['complete', 'Complete'],
];

// UI-6 · PFE files: what is missing, and who must upload it (US-21)
export default function Files() {
  const [state, setState] = useState('');
  const { data, error, loading } = useLoad(`/files?state=${state}`);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorNotice error={error} />;

  return (
    <>
      <PageHeader
        title="PFE files"
        subtitle="A defense can be scheduled once the authorization, the thesis and the plagiarism report are uploaded."
      />
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <div role="group" aria-label="Filter by state" className="flex flex-wrap gap-2">
          {FILTERS.map(([value, text]) => (
            <button
              key={value}
              type="button"
              aria-pressed={state === value}
              onClick={() => setState(value)}
              className={`min-h-9 rounded-full border px-3.5 text-sm font-semibold ${state === value ? 'border-primary bg-primary-soft text-primary' : 'border-control bg-surface text-body hover:bg-soft'}`}
            >
              {text}
            </button>
          ))}
        </div>
        <p role="status" className="text-sm text-muted">
          {plural(data.length, 'file', 'files')}
        </p>
      </div>
      {data.length === 0 ? (
        <Empty title={state ? `No ${state} file` : 'No file yet'}>
          {state
            ? 'Choose another filter to see the other files.'
            : 'A file opens for each student when a teacher assigns them.'}
        </Empty>
      ) : (
        <Table head={['Student', 'Authorization', 'Thesis', 'Plagiarism', 'Status', '(Action)']}>
          {data.map((f) => (
            <tr key={f.assignmentId}>
              <th scope="row" className="min-w-52 text-left font-semibold">
                {f.student.name}
                <div className="mt-0.5 text-[13px] font-normal text-muted">
                  {f.subject} · {f.supervisor.name}
                </div>
              </th>
              {['AUTHORIZATION', 'THESIS', 'PLAGIARISM'].map((type) => (
                <td key={type}>
                  <Received file={f} type={type} />
                </td>
              ))}
              <td className="min-w-40">
                <State file={f} />
              </td>
              <td className="whitespace-nowrap text-right">
                {f.defense ? (
                  <Link
                    to="/defenses"
                    aria-label={`See the defense of ${f.student.name}`}
                    className="font-semibold text-primary hover:text-primary-dark"
                  >
                    See defense
                  </Link>
                ) : (
                  f.complete && (
                    <LinkButton
                      to={`/admin/files/${f.assignmentId}/defense`}
                      aria-label={`Schedule the defense of ${f.student.name}`}
                    >
                      Schedule
                    </LinkButton>
                  )
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}

// "Not yet": the student cannot upload before the authorization (BR11).
function Received({ file, type }) {
  const missing = (t) => file.missing.some((m) => m.type === t);
  if (!missing(type)) return <Badge tone="green">Received</Badge>;
  return type !== 'AUTHORIZATION' && missing('AUTHORIZATION') ? (
    <Badge>Not yet</Badge>
  ) : (
    <Badge tone="amber">Missing</Badge>
  );
}

function State({ file: { missing, complete, defense, student, supervisor } }) {
  if (defense)
    return (
      <>
        <StatusBadge status={defense.status} />
        <div className="mt-1 whitespace-nowrap text-[13px] text-muted">
          {formatDate(defense.date)}, {defense.slot}
        </div>
      </>
    );
  if (complete) return <span className="font-semibold">Complete</span>;
  const expected = missing[0].expected;
  return (
    <>
      Waiting for the {expected}
      <div className="mt-0.5 text-[13px] text-muted">
        {expected === 'student' ? student.name : supervisor.name}
      </div>
    </>
  );
}
