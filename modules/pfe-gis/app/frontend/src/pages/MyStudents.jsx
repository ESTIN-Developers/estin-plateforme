import Documents from '../components/Documents.jsx';
import {
  Avatar,
  Badge,
  Card,
  Empty,
  ErrorNotice,
  LinkButton,
  Loading,
  PageHeader,
} from '../components/ui.jsx';
import { formatDay } from '../format.js';
import { useLoad } from '../useLoad.js';

// The students a teacher supervises, and their defense authorization (US-19).
export default function MyStudents() {
  const { data, error, loading, reload } = useLoad('/files');
  if (loading && !data) return <Loading />;
  if (error) return <ErrorNotice error={error} />;

  return (
    <>
      <PageHeader
        title="My students"
        subtitle="Upload the defense authorization when a student is ready. They can then add the thesis and the plagiarism report."
      />
      {data.length === 0 && (
        <Empty
          title="No student yet"
          action={<LinkButton to="/teacher/subjects">See my subjects</LinkButton>}
        >
          Students appear here once you assign them to one of your subjects.
        </Empty>
      )}
      {data.map((f) => (
        <Card as="section" key={f.assignmentId} className="px-5 pb-1.5 pt-5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-line pb-4">
            <Avatar name={f.student.name} />
            <div className="min-w-0 flex-1 basis-60">
              <h2 className="font-semibold">{f.student.name}</h2>
              <p className="text-[13px] text-muted">
                {f.student.program} {f.student.group} · {f.subject}
              </p>
            </div>
            {f.defense ? (
              <span className="text-sm text-body">
                Defense: {formatDay(f.defense.date)}, {f.defense.slot}
              </span>
            ) : (
              <Badge tone={f.complete ? 'green' : 'amber'}>
                {f.complete ? 'File complete' : `${3 - f.missing.length} of 3 documents`}
              </Badge>
            )}
          </div>
          <Documents file={f} onChange={reload} />
        </Card>
      ))}
    </>
  );
}
