import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/icons.jsx';
import {
  Badge,
  Card,
  Empty,
  ErrorNotice,
  Loading,
  PageHeader,
  Places,
  StatCard,
  StatusBadge,
  Table,
  controlClass,
} from '../components/ui.jsx';
import { plural } from '../format.js';
import { useLoad } from '../useLoad.js';

// Overview of the campaign: who needs attention (US-17), then every subject
// with its students (US-16).
export default function Overview() {
  const [query, setQuery] = useState('');
  const { data, error, loading } = useLoad(`/admin/overview?q=${encodeURIComponent(query.trim())}`);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorNotice error={error} />;
  const {
    projects,
    studentsCount,
    assignedCount,
    studentsWithoutSubject,
    subjectsWithoutApplication,
  } = data;
  const notApplied = studentsWithoutSubject.filter((s) => s.activeApplications === 0).length;

  return (
    <>
      <PageHeader
        title="Overview"
        subtitle="Follow the campaign: every subject, its supervisor and its students."
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Students assigned" value={assignedCount} extra={`of ${studentsCount}`} />
        <StatCard label="Without a subject" value={studentsWithoutSubject.length} />
        <StatCard label="Did not apply" value={notApplied} />
        <StatCard label="Subjects without application" value={subjectsWithoutApplication.length} />
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <Attention title="Students without a subject" empty="Every student has a subject.">
          {studentsWithoutSubject.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-4 px-5 py-3">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{s.name}</span>
                <span className="block text-[13px] text-muted">
                  {s.studentId} · {s.program} {s.group}
                </span>
              </span>
              {s.activeApplications ? (
                <Badge tone="amber">
                  {plural(s.activeApplications, 'application', 'applications')}
                </Badge>
              ) : (
                <Badge tone="red">Did not apply</Badge>
              )}
            </li>
          ))}
        </Attention>
        <Attention
          title="Open subjects without an application"
          empty="Every open subject has at least one application."
        >
          {subjectsWithoutApplication.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-4 px-5 py-3">
              <span className="min-w-0">
                <Link
                  to={`/catalog/${s.id}`}
                  className="block truncate font-semibold hover:text-primary"
                >
                  {s.title}
                </Link>
                <span className="block text-[13px] text-muted">{s.supervisor.name}</span>
              </span>
              <span className="shrink-0 text-[13px]">
                <Places subject={s} />
              </span>
            </li>
          ))}
        </Attention>
      </div>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold">Projects</h2>
            <p role="status" className="mt-0.5 text-sm text-muted">
              {plural(projects.length, 'subject', 'subjects')}
            </p>
          </div>
          <label className="relative w-full sm:w-80">
            <span className="sr-only">Search the projects</span>
            <Icon name="search" className="absolute left-3.5 top-3.5 size-4 text-muted" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Student, student ID, subject…"
              className={`${controlClass} h-11 w-full pl-10 pr-3`}
            />
          </label>
        </div>
        {projects.length === 0 ? (
          <Empty title="No project found">
            {query
              ? 'Try another name, or check the list of students without a subject above.'
              : 'Subjects appear here once teachers write them.'}
          </Empty>
        ) : (
          <Table head={['Subject', 'Supervisor', 'Status', 'Places', 'Students']}>
            {projects.map((p) => (
              <tr key={p.id}>
                <th scope="row" className="text-left font-semibold">
                  {p.title}
                  <div className="mt-0.5 text-[13px] font-normal text-muted">{p.domain}</div>
                </th>
                <td className="whitespace-nowrap">{p.supervisor.name}</td>
                <td>
                  <StatusBadge status={p.status} />
                </td>
                <td className="whitespace-nowrap tabular-nums">
                  {p.students.length} of {p.capacity}
                  {p.inconsistent && (
                    <div className="mt-1">
                      <Badge tone="red">Too many students</Badge>
                    </div>
                  )}
                </td>
                <td>
                  {p.students.length === 0 && <span className="text-muted">–</span>}
                  {p.students.map((s) => (
                    <div key={s.id} className="whitespace-nowrap">
                      {s.name} <span className="text-[13px] text-muted">{s.studentId}</span>
                    </div>
                  ))}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </section>
    </>
  );
}

function Attention({ title, empty, children }) {
  return (
    <Card as="section">
      <h2 className="border-b border-line px-5 py-3.5 text-[15px] font-semibold">{title}</h2>
      {children.length ? (
        <ul className="max-h-[25rem] divide-y divide-line overflow-y-auto text-sm">{children}</ul>
      ) : (
        <p className="px-5 py-6 text-sm text-muted">{empty}</p>
      )}
    </Card>
  );
}
