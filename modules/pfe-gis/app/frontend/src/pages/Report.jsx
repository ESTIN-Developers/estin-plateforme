import { useState } from 'react';
import { download } from '../api.js';
import Select from '../components/Select.jsx';
import {
  Button,
  Empty,
  ErrorNotice,
  Loading,
  PageHeader,
  StatusBadge,
  Table,
} from '../components/ui.jsx';
import { formatLongDate, plural } from '../format.js';
import { useLoad } from '../useLoad.js';

const NO_FILTER = { program: '', specialty: '', group: '', teacher: '' };

// Assignment report (US-18). The screen and the Excel file use the same
// filters; the PDF is the page itself, printed.
export default function Report() {
  const [filter, setFilter] = useState(NO_FILTER);
  const [exportError, setExportError] = useState(null);
  const search = new URLSearchParams(Object.entries(filter).filter(([, v]) => v)).toString();
  const { data, error, loading } = useLoad(`/admin/report?${search}`);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorNotice error={error} />;
  const { rows, programs, specialties, groups, teachers } = data;
  const set = (key) => (value) => setFilter((f) => ({ ...f, [key]: value }));
  const chosen = [
    filter.program,
    filter.specialty,
    filter.group,
    teachers.find((t) => t.id === filter.teacher)?.name,
  ].filter(Boolean);

  function excel() {
    setExportError(null);
    download(`/admin/report.xlsx?${search}`).catch(setExportError);
  }

  return (
    <>
      <PageHeader
        title="Assignment report"
        subtitle="One line per student: subject, supervisor and status."
        actions={
          <div className="flex flex-wrap gap-2.5 print:hidden">
            <Button kind="secondary" disabled={loading} onClick={() => window.print()}>
              Print or save as PDF
            </Button>
            <Button disabled={loading} onClick={excel}>
              Export to Excel
            </Button>
          </div>
        }
      />
      <ErrorNotice error={exportError} />
      <p className="hidden text-sm print:block">
        ESTIN · Academic year 2026–2027 · {formatLongDate(Date.now())}
        {chosen.length > 0 && ` · Filter: ${chosen.join(', ')}`}
      </p>
      <div role="search" className="flex flex-wrap items-end gap-3 print:hidden">
        <Select
          label="Program"
          all="All programs"
          value={filter.program}
          onChange={set('program')}
          options={programs}
        />
        <Select
          label="Specialty"
          all="All specialties"
          value={filter.specialty}
          onChange={set('specialty')}
          options={specialties}
        />
        <Select
          label="Group"
          all="All groups"
          value={filter.group}
          onChange={set('group')}
          options={groups}
        />
        <Select
          label="Teacher"
          all="All teachers"
          value={filter.teacher}
          onChange={set('teacher')}
          options={teachers.map((t) => [t.id, t.name])}
        />
      </div>
      <div className="-mb-2 flex min-h-6 items-center gap-5 text-sm">
        <p role="status" className="text-muted">
          {plural(rows.length, 'student', 'students')} ·{' '}
          {rows.filter((r) => r.status === 'ASSIGNED').length} assigned
        </p>
        {search && (
          <button
            type="button"
            onClick={() => setFilter(NO_FILTER)}
            className="font-semibold text-primary hover:text-primary-dark print:hidden"
          >
            Clear filters
          </button>
        )}
      </div>
      {rows.length === 0 ? (
        <Empty title="No student matches">
          Change or clear a filter. The teacher filter keeps only students already assigned to that
          teacher.
        </Empty>
      ) : (
        <Table head={['Student', 'Program', 'Subject', 'Supervisor', 'Assigned on', 'Status']}>
          {rows.map(({ student, status, subject, supervisor, assignedAt }) => (
            <tr key={student.id} className="break-inside-avoid">
              <th scope="row" className="whitespace-nowrap text-left font-semibold">
                {student.name}
                <div className="mt-0.5 text-[13px] font-normal text-muted">{student.studentId}</div>
              </th>
              <td>
                {student.program} {student.group}
                <div className="mt-0.5 whitespace-nowrap text-[13px] text-muted">
                  {student.specialty}
                </div>
              </td>
              <td>{subject || <span className="text-muted">–</span>}</td>
              <td className="whitespace-nowrap">
                {supervisor?.name || <span className="text-muted">–</span>}
              </td>
              <td className="whitespace-nowrap">
                {assignedAt ? (
                  new Date(assignedAt).toLocaleDateString('en-GB')
                ) : (
                  <span className="text-muted">–</span>
                )}
              </td>
              <td>
                <StatusBadge status={status} />
              </td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
