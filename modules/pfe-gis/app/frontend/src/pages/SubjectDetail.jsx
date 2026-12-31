import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import {
  Avatar,
  Badge,
  Button,
  Card,
  ErrorNotice,
  Field,
  Loading,
  Notice,
  PageHeader,
  Places,
  StatusBadge,
  SubjectSheet,
} from '../components/ui.jsx';
import { useToast } from '../toast.jsx';
import { useLoad } from '../useLoad.js';
import { useUnsaved } from '../useUnsaved.jsx';

const MAX_APPLICATIONS = 3;

// UI-3 · Subject sheet (US-08) and application (US-10)
export default function SubjectDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const search = useLocation().state?.search; // filters of the catalog we came from
  const { data: subject, error, loading } = useLoad(`/catalog/${id}`);
  if (loading) return <Loading />;
  if (error) return <ErrorNotice error={error} />;

  return (
    <>
      <PageHeader
        back={{ to: search ? `/catalog?${search}` : '/catalog', label: 'Subject catalog' }}
        title={subject.title}
        subtitle={subject.domain}
        actions={subject.full && <Badge>Full</Badge>}
      />
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
        <Card as="article" className="p-6 sm:p-7">
          <SubjectSheet subject={subject} />
        </Card>
        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-4 p-5">
            <div className="flex items-center gap-3">
              <Avatar name={subject.supervisor.name} />
              <div className="min-w-0 text-sm leading-snug">
                <div className="font-semibold">{subject.supervisor.name}</div>
                <a
                  href={`mailto:${subject.supervisor.email}`}
                  className="text-primary hover:text-primary-dark"
                >
                  {subject.supervisor.email}
                </a>
              </div>
            </div>
            <div className="border-t border-line pt-3.5 text-sm font-semibold">
              <Places subject={subject} />
            </div>
          </Card>
          {user.role === 'ETUDIANT' && <Apply subject={subject} />}
        </div>
      </div>
    </>
  );
}

function Apply({ subject }) {
  const navigate = useNavigate();
  const applications = useLoad('/student/applications');
  const [motivation, setMotivation] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const { dialog, allowLeaving } = useUnsaved(motivation.trim() !== '');
  if (!applications.data) return <ErrorNotice error={applications.error} />;

  const list = applications.data;
  const mine = list.find((a) => a.subjectId === subject.id && a.status !== 'WITHDRAWN');
  const active = list.filter((a) => a.status === 'PENDING' || a.status === 'ACCEPTED').length;
  const assigned = list.find((a) => a.assigned);

  async function send(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/catalog/${subject.id}/apply`, { method: 'POST', body: { motivation } });
      toast(`Your application to “${subject.title}” was sent.`);
      allowLeaving();
      navigate('/student/applications');
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  if (mine)
    return (
      <Card className="flex flex-col items-start gap-3 p-5 text-sm">
        <h2 className="font-display text-lg font-semibold">Your application</h2>
        <StatusBadge status={mine.assigned ? 'ASSIGNED' : mine.status} />
        <p className="leading-relaxed text-body">“{mine.motivation}”</p>
        <Link to="/student/applications" className="font-semibold text-primary">
          My applications
        </Link>
      </Card>
    );

  // The server checks these rules too (BR6, BR7); the screen explains them before.
  const blocked = assigned
    ? `You are already assigned to “${assigned.subjectTitle}”.`
    : subject.full
      ? 'All places are taken.'
      : active >= MAX_APPLICATIONS
        ? '3 applications maximum. Withdraw one to apply here.'
        : null;

  return (
    <Card as="form" noValidate onSubmit={send} className="flex flex-col gap-4 p-5">
      {dialog}
      <h2 className="font-display text-lg font-semibold">Apply</h2>
      {blocked ? (
        <Notice>{blocked}</Notice>
      ) : (
        <>
          {error && !error.details.motivation && <ErrorNotice error={error} />}
          <Field
            id="motivation"
            label="Motivation"
            textarea
            rows={5}
            value={motivation}
            onChange={(e) => setMotivation(e.target.value)}
            hint="Why this subject, and what have you already done that helps?"
            error={error?.details.motivation && 'Write a few lines for the teacher.'}
          />
          <p className="text-[13px] text-muted">
            {active} of {MAX_APPLICATIONS} applications used
          </p>
        </>
      )}
      <Button type="submit" disabled={busy || !!blocked}>
        {busy ? 'Sending…' : 'Apply'}
      </Button>
    </Card>
  );
}
