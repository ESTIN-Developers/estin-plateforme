import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import {
  Button,
  Card,
  ConfirmDialog,
  Empty,
  ErrorNotice,
  Field,
  LinkButton,
  Loading,
  Notice,
  PageHeader,
  StatusBadge,
  Steps,
  SubjectSheet,
} from '../components/ui.jsx';
import { plural } from '../format.js';
import { useToast } from '../toast.jsx';
import { useUnsaved } from '../useUnsaved.jsx';

const EMPTY = {
  title: '',
  description: '',
  problemStatement: '',
  objectives: '',
  domain: '',
  technologies: '',
  skills: '',
  constraints: '',
  capacity: 1,
};
const STAGES = ['Draft', 'Submitted', 'Under review', 'Validated'];
const STAGE_OF = {
  DRAFT: [0, 'blue'],
  CHANGES_REQUESTED: [0, 'amber'],
  SUBMITTED: [1, 'blue'],
  UNDER_REVIEW: [2, 'blue'],
  REJECTED: [2, 'red'],
  VALIDATED: [3, 'green'],
  CLOSED: [3, 'green'],
};
const HELP = {
  DRAFT: 'Only you can see this draft. Submit it when it is ready.',
  CHANGES_REQUESTED: 'The PFE office asked for changes. Edit the subject, then submit it again.',
  SUBMITTED: 'Waiting for the PFE office. The subject cannot be edited for now.',
  UNDER_REVIEW: 'The PFE office is reading it. The subject cannot be edited for now.',
  VALIDATED: 'Students can see this subject and apply.',
  CLOSED: 'All places are taken. The subject is closed to applications.',
  REJECTED: 'This subject was not accepted. You can propose another one.',
};

// UI-1 · Subject: write (US-03), edit or delete (US-04), submit (US-05)
export default function SubjectForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [subject, setSubject] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [blocked, setBlocked] = useState(''); // why a new subject is not allowed (AC4)
  const [saved, setSaved] = useState(EMPTY); // last saved text, to know what would be lost
  const toast = useToast();
  const { dialog, allowLeaving } = useUnsaved(Object.keys(EMPTY).some((k) => form[k] !== saved[k]));
  const savedId = useRef(id); // set after the first save, so a retry updates instead of creating twice

  useEffect(() => {
    savedId.current = id;
    setErrors({});
    setError(null);
    setBlocked('');
    setLoading(true);
    if (!id) {
      setSubject(null);
      setForm(EMPTY);
      setSaved(EMPTY);
      api('/teacher/subjects')
        .then((d) => setBlocked(d.createBlockedReason ?? ''))
        .catch(setError)
        .finally(() => setLoading(false));
      return;
    }
    api(`/teacher/subjects/${id}`)
      .then((s) => {
        setSubject(s);
        const text = Object.fromEntries(Object.keys(EMPTY).map((k) => [k, s[k]]));
        setForm(text);
        setSaved(text);
      })
      .catch(setError)
      .finally(() => setLoading(false));
  }, [id]);

  async function save() {
    const s = savedId.current
      ? await api(`/teacher/subjects/${savedId.current}`, { method: 'PUT', body: form })
      : await api('/teacher/subjects', { method: 'POST', body: form });
    savedId.current = s.id;
    return s;
  }

  // Runs an action, then goes back to the list with its message.
  async function run(action) {
    setBusy(true);
    setErrors({});
    setError(null);
    try {
      toast(await action());
      allowLeaving();
      navigate('/teacher/subjects');
    } catch (err) {
      setErrors(err.details);
      setError(err);
      const first = Object.keys(EMPTY).find((k) => err.details[k]);
      if (first) document.getElementById(first)?.focus();
    } finally {
      setBusy(false);
      setConfirmDelete(false);
    }
  }

  const saveOnly = () =>
    run(async () => {
      const s = await save();
      return `“${s.title}” was saved.`;
    });
  const submit = () =>
    run(async () => {
      const s = await save();
      await api(`/teacher/subjects/${s.id}/submit`, { method: 'POST' });
      return `“${s.title}” was sent to the PFE office.`;
    });
  const remove = () =>
    run(async () => {
      await api(`/teacher/subjects/${id}`, { method: 'DELETE' });
      return 'The draft was deleted.';
    });

  if (loading) return <Loading />;
  if (id && !subject) return <ErrorNotice error={error} />;
  if (blocked)
    return (
      <>
        <PageHeader back={{ to: '/teacher/subjects', label: 'My subjects' }} title="New subject" />
        <Empty
          title={blocked}
          action={<LinkButton to="/teacher/subjects">See my subjects</LinkButton>}
        >
          You have reached the limit for this year. Delete a draft if you want to propose something
          else.
        </Empty>
      </>
    );
  const [stage, tone] = STAGE_OF[subject?.status ?? 'DRAFT'];

  const field = (key, label, props) => (
    <Field
      id={key}
      label={label}
      value={form[key]}
      onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      error={errors[key] && `${label} is required.`}
      {...props}
    />
  );

  return (
    <>
      <PageHeader
        back={{ to: '/teacher/subjects', label: 'My subjects' }}
        title={subject ? subject.title : 'New subject'}
        subtitle={
          subject
            ? HELP[subject.status]
            : 'Describe the project. You can save a draft and finish it later.'
        }
        actions={subject && <StatusBadge status={subject.status} />}
      />
      <Card className="px-5 py-4">
        <Steps label="Progress of the subject" steps={STAGES} current={stage} tone={tone} />
      </Card>
      {subject?.decisionReason && (
        <Notice tone={subject.status === 'REJECTED' ? 'red' : 'amber'} title="PFE office:">
          {subject.decisionReason}
        </Notice>
      )}
      {error && Object.keys(errors).length > 0 ? (
        <Notice tone="red">Nothing was saved. Complete the fields marked in red.</Notice>
      ) : (
        <ErrorNotice error={error} />
      )}

      {subject && !subject.editable ? (
        <Card className="p-6 sm:p-7">
          <p className="mb-5 text-sm text-muted">
            {subject.domain} · {plural(subject.capacity, 'student', 'students')}
          </p>
          <SubjectSheet subject={subject} />
        </Card>
      ) : (
        <Card as="form" noValidate className="flex flex-col" onSubmit={(e) => e.preventDefault()}>
          <Section title="The project" text="What students read first in the catalog.">
            {field('title', 'Title')}
            {field('description', 'Description', {
              textarea: true,
              hint: 'Two or three sentences.',
            })}
            {field('problemStatement', 'Problem statement', {
              textarea: true,
              hint: 'What does not work today, and for whom?',
            })}
            {field('objectives', 'Objectives', {
              textarea: true,
              hint: 'What will exist at the end of the PFE, and how will you measure it?',
            })}
          </Section>
          <Section
            title="Details"
            text="They help students find the subject and judge if it suits them."
          >
            <div className="grid gap-5 sm:grid-cols-2">
              {field('domain', 'Domain', { optional: true, placeholder: 'Security' })}
              {field('technologies', 'Technologies', { optional: true, placeholder: 'Go, React' })}
              {field('skills', 'Skills needed', { optional: true })}
              {field('constraints', 'Constraints', { optional: true })}
            </div>
            <fieldset>
              <legend className="mb-2 text-sm font-semibold">Number of students</legend>
              <div className="flex flex-wrap gap-2.5">
                {[
                  [1, 'One student'],
                  [2, 'Two students'],
                ].map(([n, label]) => (
                  <label
                    key={n}
                    className={`flex min-h-11 items-center gap-2.5 rounded-[10px] border px-4 text-sm ${
                      form.capacity === n
                        ? 'border-primary bg-primary-soft font-semibold'
                        : 'border-control'
                    }`}
                  >
                    <input
                      type="radio"
                      name="capacity"
                      checked={form.capacity === n}
                      onChange={() => setForm({ ...form, capacity: n })}
                      className="size-[18px] shrink-0 appearance-none rounded-full border border-muted transition-[border-width] checked:border-[5px] checked:border-fill checked:bg-white forced-colors:appearance-auto"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
          </Section>
          <div className="flex flex-wrap items-center justify-end gap-2.5 px-6 py-5 sm:px-7">
            {subject?.status === 'DRAFT' && (
              <Button
                kind="danger"
                onClick={() => setConfirmDelete(true)}
                disabled={busy}
                className="mr-auto"
              >
                Delete draft
              </Button>
            )}
            <Button kind="secondary" onClick={saveOnly} disabled={busy}>
              {subject?.status === 'CHANGES_REQUESTED' ? 'Save changes' : 'Save draft'}
            </Button>
            <Button onClick={submit} disabled={busy}>
              Submit for review
            </Button>
          </div>
        </Card>
      )}
      {dialog}
      {confirmDelete && (
        <ConfirmDialog
          title="Delete this draft?"
          confirmLabel="Delete draft"
          kind="danger"
          busy={busy}
          onConfirm={remove}
          onCancel={() => setConfirmDelete(false)}
        >
          “{subject.title}” will be deleted. This cannot be undone.
        </ConfirmDialog>
      )}
    </>
  );
}

function Section({ title, text, children }) {
  return (
    <section className="grid gap-5 border-b border-line p-6 sm:p-7 xl:grid-cols-[220px_1fr] xl:gap-8">
      <div>
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">{text}</p>
      </div>
      <div className="flex min-w-0 flex-col gap-5">{children}</div>
    </section>
  );
}
