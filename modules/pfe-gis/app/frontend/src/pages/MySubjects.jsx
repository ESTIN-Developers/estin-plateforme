import { Link } from 'react-router-dom';
import {
  Button,
  Empty,
  ErrorNotice,
  LinkButton,
  Loading,
  Notice,
  PageHeader,
  Places,
  StatCard,
  StatusBadge,
  Table,
} from '../components/ui.jsx';
import { useLoad } from '../useLoad.js';

// UI-1 · My subjects (US-05 AC2, US-07)
export default function MySubjects() {
  const { data, error, loading } = useLoad('/teacher/subjects');
  if (loading) return <Loading />;
  if (error) return <ErrorNotice error={error} />;
  const { subjects, canCreate, createBlockedReason, reminder, maxSubjects } = data;
  const published = subjects.filter((s) => s.status === 'VALIDATED' || s.status === 'CLOSED');
  const active = subjects.filter((s) => s.status !== 'REJECTED').length;

  return (
    <>
      <PageHeader
        title="My subjects"
        subtitle="Write your subjects, send them to the PFE office, and follow their status."
        actions={
          canCreate ? (
            <LinkButton to="/teacher/subjects/new">New subject</LinkButton>
          ) : (
            <>
              <span id="limit" className="text-sm text-muted">
                {createBlockedReason}
              </span>
              <Button disabled aria-describedby="limit">
                New subject
              </Button>
            </>
          )
        }
      />
      {reminder && <Notice title="Reminder.">{reminder}</Notice>}
      {subjects.length === 0 ? (
        <Empty
          title="No subject yet"
          action={<LinkButton to="/teacher/subjects/new">Write a subject</LinkButton>}
        >
          Each teacher proposes 2 to {maxSubjects} subjects per year. A draft stays private until
          you submit it.
        </Empty>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <StatCard label="Subjects this year" value={active} extra={`of ${maxSubjects}`} />
            <StatCard label="Validated" value={published.length} />
            <StatCard
              label="Applications received"
              value={published.reduce((n, s) => n + s.applicationsCount, 0)}
            />
            <StatCard
              label="Students assigned"
              value={published.reduce((n, s) => n + s.capacity - s.remainingPlaces, 0)}
            />
          </div>
          <Table head={['Subject', 'Status', 'Places', 'Applications', '(Action)']}>
            {subjects.map((s) => (
              <Row key={s.id} subject={s} />
            ))}
          </Table>
        </>
      )}
    </>
  );
}

function Row({ subject: s }) {
  const published = s.status === 'VALIDATED' || s.status === 'CLOSED';
  const showReason =
    s.decisionReason && (s.status === 'CHANGES_REQUESTED' || s.status === 'REJECTED');
  return (
    <tr>
      <th scope="row" className="max-w-[380px] text-left font-normal">
        <Link to={`/teacher/subjects/${s.id}`} className="font-semibold hover:text-primary">
          {s.title}
        </Link>
        <div className="mt-0.5 text-[13px] text-muted">{s.domain}</div>
        {showReason && (
          <div className="mt-1.5 text-[13px] leading-normal text-warn">
            PFE office: {s.decisionReason}
          </div>
        )}
      </th>
      <td>
        <StatusBadge status={s.status} />
      </td>
      <td>
        {published ? <Places subject={s} /> : <span className="text-muted">{s.capacity}</span>}
      </td>
      <td className="tabular-nums">
        {published ? s.applicationsCount : <span className="text-muted">–</span>}
      </td>
      <td className="whitespace-nowrap text-right">
        <Link
          to={`/teacher/subjects/${s.id}${published ? '/applications' : ''}`}
          className="font-semibold text-primary hover:text-primary-dark"
        >
          {published ? 'View applications' : s.editable ? 'Edit' : 'View'}
        </Link>
      </td>
    </tr>
  );
}
