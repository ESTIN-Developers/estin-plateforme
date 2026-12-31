import Documents from '../components/Documents.jsx';
import {
  Avatar,
  Card,
  ErrorNotice,
  LinkButton,
  Loading,
  Notice,
  PageHeader,
  Steps,
  StatusBadge,
  SubjectSheet,
} from '../components/ui.jsx';
import { formatDay, formatLongDate } from '../format.js';
import { useLoad } from '../useLoad.js';

const STAGES = ['Apply to subjects', 'A teacher accepts you', 'Assignment confirmed'];
const FILE_STAGES = ['Assigned', 'Authorization', 'Documents', 'Defense', 'Report'];

// UI-5 · My PFE: the official subject and supervisor (US-15), the documents
// (US-20), then the defense and its report (US-28)
export default function MyPfe() {
  const { data, error, loading, reload } = useLoad('/student/pfe');
  const applications = useLoad('/student/applications');
  if ((loading && !data) || (applications.loading && !applications.data)) return <Loading />;
  if (error || applications.error) return <ErrorNotice error={error || applications.error} />;
  if (data.assigned) return <Assigned pfe={data} reload={reload} />;

  const has = (status) => applications.data.some((a) => a.status === status);
  const [stage, title, text] = has('ACCEPTED')
    ? [
        2,
        'A teacher accepted you',
        'The teacher still has to confirm the assignment. Your subject and supervisor will then appear here.',
      ]
    : has('PENDING')
      ? [
          1,
          'Your applications are being read',
          'You will see your subject and supervisor here once a teacher assigns you.',
        ]
      : [0, 'You have no subject yet', data.message];
  return (
    <>
      <PageHeader title="My PFE" subtitle="Your official subject and supervisor." />
      <Card className="px-5 py-4">
        <Steps label="Your progress" steps={STAGES} current={stage} />
      </Card>
      <Card className="flex flex-col items-start gap-2 p-6 sm:p-7">
        <h2 className="font-display text-xl font-semibold">{title}</h2>
        <p className="max-w-[60ch] text-[15px] leading-relaxed text-body">{text}</p>
        <LinkButton to={stage === 0 ? '/catalog' : '/student/applications'} className="mt-3">
          {stage === 0 ? 'Browse the catalog' : 'See my applications'}
        </LinkButton>
      </Card>
    </>
  );
}

// Where the file stands, and what the student has to do now.
function progress({ missing, complete, defense }) {
  if (defense?.status === 'REPORT_UPLOADED')
    return [4, 'green', 'Your defense is finished.', 'Its report is with your documents.'];
  if (defense?.status === 'HELD')
    return [4, 'blue', 'Your defense took place.', 'The jury president will upload the report.'];
  if (defense)
    return [3, 'blue', 'Your defense is scheduled.', 'Your documents can no longer be changed.'];
  if (complete)
    return [3, 'blue', 'Your file is complete.', 'The PFE office will now schedule your defense.'];
  if (missing.some((m) => m.expected === 'supervisor'))
    return [
      1,
      'blue',
      'Your supervisor uploads the defense authorization first.',
      'You can then add your thesis and your plagiarism report.',
    ];
  return [
    2,
    'amber',
    'Your turn.',
    `Upload your ${missing.map((m) => m.name).join(' and your ')}. The defense is scheduled after that.`,
  ];
}

function Assigned({ pfe: { subject, supervisor, assignedAt, file }, reload }) {
  const [stage, tone, title, text] = progress(file);
  return (
    <>
      <PageHeader
        title="My PFE"
        subtitle="Your official subject, your documents and your defense."
      />
      <section className="rounded-2xl bg-navy p-6 text-white sm:p-8">
        <p className="text-sm text-navy-text">
          Assigned on {formatLongDate(assignedAt)}
          {subject.domain && ` · ${subject.domain}`}
        </p>
        <h2 className="mt-2 max-w-[24ch] font-display text-[28px] font-semibold leading-tight sm:text-[32px]">
          {subject.title}
        </h2>
      </section>
      <Card className="px-5 py-4">
        <Steps label="Your progress" steps={FILE_STAGES} current={stage} tone={tone} />
      </Card>
      <Notice tone={tone} title={title}>
        {text}
      </Notice>
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card as="section" className="px-5 pb-1.5 pt-5 sm:px-7">
            <h2 className="font-display text-xl font-semibold">Documents</h2>
            <Documents file={file} onChange={reload} />
          </Card>
          <Card as="section" className="p-5 sm:p-7">
            <h2 className="mb-4 font-display text-xl font-semibold">Subject</h2>
            <SubjectSheet subject={subject} />
          </Card>
        </div>
        <div className="flex min-w-0 flex-col gap-6 max-lg:order-first">
          <DefenseCard defense={file.defense} />
          <Card className="p-5">
            <h2 className="text-sm font-semibold text-muted">Supervisor</h2>
            <div className="mt-3 flex items-center gap-3">
              <Avatar name={supervisor.name} />
              <div className="min-w-0 text-sm leading-snug">
                <div className="font-semibold">{supervisor.name}</div>
                <a
                  href={`mailto:${supervisor.email}`}
                  className="text-primary hover:text-primary-dark"
                >
                  {supervisor.email}
                </a>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

function DefenseCard({ defense: d }) {
  return (
    <Card as="section" className="p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-muted">Defense</h2>
        {d && <StatusBadge status={d.status} />}
      </div>
      {d ? (
        <>
          <p className="mt-3 font-display text-lg font-semibold leading-snug">
            {formatDay(d.date)}
          </p>
          <p className="text-[15px] text-body">
            {d.slot} – {d.end} · {d.room}
          </p>
          <h3 className="mt-4 text-[13px] font-semibold text-muted">Jury</h3>
          <ul className="mt-1 text-sm leading-relaxed">
            {d.jury.map((j) => (
              <li key={j.id}>
                {j.name} {j.president && <span className="text-muted">(president)</span>}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-2 text-sm leading-relaxed text-body">
          Not scheduled yet. The date, the room and the jury will appear here.
        </p>
      )}
    </Card>
  );
}
