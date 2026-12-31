// Building blocks shared by every screen.
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { initials, plural } from '../format.js';
import Icon from './icons.jsx';

// ---------- actions ----------

const BUTTON = {
  primary: 'bg-fill text-white border-fill hover:bg-fill-dark hover:border-fill-dark',
  secondary: 'bg-surface text-ink border-control hover:bg-page',
  danger: 'bg-surface text-danger border-danger-line hover:bg-danger-soft',
};
const buttonClass = (kind = 'primary') =>
  `inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-[10px] border px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${BUTTON[kind]}`;

export function Button({ kind, className = '', ...props }) {
  return <button type="button" className={`${buttonClass(kind)} ${className}`} {...props} />;
}

export function LinkButton({ kind, className = '', ...props }) {
  return <Link className={`${buttonClass(kind)} ${className}`} {...props} />;
}

// A modal question. Rendered only while open; Escape and Cancel call onCancel.
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  kind = 'primary',
  busy,
  onConfirm,
  onCancel,
}) {
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current.open) ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={onCancel}
      aria-labelledby="dialog-title"
      className="appear m-auto w-[min(440px,calc(100vw-32px))] rounded-2xl border border-line bg-surface p-6 text-ink backdrop:bg-black/50"
    >
      <h2 id="dialog-title" className="font-display text-xl font-semibold">
        {title}
      </h2>
      <div className="mt-2 text-[15px] leading-relaxed text-body">{children}</div>
      <div className="mt-6 flex justify-end gap-2.5">
        <Button kind="secondary" onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button kind={kind} disabled={busy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}

// ---------- status ----------

const TONE = {
  green: 'text-ok bg-ok-soft',
  amber: 'text-warn bg-warn-soft',
  red: 'text-danger bg-danger-soft',
  blue: 'text-primary bg-primary-soft',
  gray: 'text-body bg-page',
};

export function Badge({ tone = 'gray', children }) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[tone]}`}
    >
      {children}
    </span>
  );
}

const STATUS = {
  DRAFT: ['Draft', 'gray'],
  SUBMITTED: ['Submitted', 'blue'],
  UNDER_REVIEW: ['Under review', 'blue'],
  CHANGES_REQUESTED: ['Changes requested', 'amber'],
  VALIDATED: ['Validated', 'green'],
  REJECTED: ['Rejected', 'red'],
  CLOSED: ['Full', 'gray'],
  PENDING: ['Pending', 'amber'],
  ACCEPTED: ['Accepted', 'green'],
  WITHDRAWN: ['Withdrawn', 'gray'],
  ASSIGNED: ['Assigned', 'green'],
  UNASSIGNED: ['Unassigned', 'red'],
  SCHEDULED: ['Scheduled', 'blue'],
  HELD: ['Held', 'amber'],
  REPORT_UPLOADED: ['Report uploaded', 'green'],
};
export const statusLabel = (status) => STATUS[status]?.[0] ?? status;

export function StatusBadge({ status }) {
  return <Badge tone={STATUS[status]?.[1]}>{statusLabel(status)}</Badge>;
}

// One seat per place: filled when a student is assigned.
export function Places({ subject }) {
  const { capacity, remainingPlaces } = subject;
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span className="flex gap-1" aria-hidden="true">
        {Array.from({ length: capacity }, (_, i) => (
          <span
            key={i}
            className={`size-2.5 rounded-full border-2 ${i < capacity - remainingPlaces ? 'border-body bg-body' : 'border-ok bg-surface'}`}
          />
        ))}
      </span>
      {remainingPlaces === 0 ? 'Full' : `${plural(remainingPlaces, 'place', 'places')} left`}
    </span>
  );
}

// Where something stands in a process. `current` is an index; `tone` colours it.
export function Steps({ steps, current, tone = 'blue', label }) {
  const now = {
    blue: 'border-fill bg-fill text-white',
    green: 'border-ok bg-ok text-surface',
    amber: 'border-warn bg-warn-soft text-warn',
    red: 'border-danger bg-danger-soft text-danger',
  }[tone];
  return (
    <ol aria-label={label} className="grid gap-x-3 gap-y-2 sm:auto-cols-fr sm:grid-flow-col">
      {steps.map((step, i) => {
        const done = i < current || (i === current && tone === 'green');
        return (
          <li
            key={step}
            aria-current={i === current ? 'step' : undefined}
            className="flex items-center gap-2.5 text-sm"
          >
            <span
              className={`flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                i === current
                  ? now
                  : done
                    ? 'border-ok bg-ok text-surface'
                    : 'border-control bg-surface text-muted'
              }`}
            >
              {done ? <Icon name="check" className="size-3.5" /> : i + 1}
            </span>
            <span className={i === current ? 'font-semibold' : done ? 'text-body' : 'text-muted'}>
              {step}
            </span>
            {i < steps.length - 1 && (
              <span
                className={`hidden h-px flex-1 sm:block ${i < current ? 'bg-ok' : 'bg-control'}`}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

// ---------- layout ----------

export function Card({ className = '', as: Tag = 'div', ...props }) {
  return <Tag className={`rounded-[14px] border border-line bg-surface ${className}`} {...props} />;
}

export function Avatar({ name }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[13px] font-bold text-primary"
    >
      {initials(name)}
    </span>
  );
}

export function PageHeader({ title, subtitle, back, actions }) {
  useEffect(() => {
    document.title = `${title} · PFE platform`;
  }, [title]);
  return (
    <div className="flex flex-col gap-4">
      {back && (
        <Link
          to={back.to}
          className="inline-flex items-center gap-1 self-start text-sm font-semibold text-primary hover:text-primary-dark"
        >
          <Icon name="back" className="size-4" /> {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1 basis-80">
          <h1 className="font-display text-[28px] font-semibold leading-tight sm:text-[32px]">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-1.5 max-w-[68ch] text-[15px] leading-relaxed text-muted">{subtitle}</p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
      </div>
    </div>
  );
}

export function Table({ head, children }) {
  return (
    <Card className="relative overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm [&_td]:px-5 [&_td]:py-4 [&_th]:px-5 [&_tbody_th]:py-4">
        <thead>
          <tr className="bg-soft text-left text-xs text-muted">
            {head.map((h) => (
              <th key={h} scope="col" className="border-b border-line py-3 font-semibold">
                {h.startsWith('(') ? <span className="sr-only">{h.slice(1, -1)}</span> : h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </Card>
  );
}

export function StatCard({ label, value, extra }) {
  return (
    <Card className="px-5 py-4">
      <div className="text-[13px] text-muted">{label}</div>
      <div className="mt-1 text-[28px] font-semibold tabular-nums tracking-tight">
        {value}{' '}
        {extra && (
          <span className="text-[15px] font-medium tracking-normal text-muted">{extra}</span>
        )}
      </div>
    </Card>
  );
}

// ---------- messages ----------

export function Notice({ tone = 'amber', title, children }) {
  return (
    <div
      role={tone === 'red' ? 'alert' : 'status'}
      className={`rounded-xl px-4.5 py-3.5 text-sm leading-relaxed ${TONE[tone]}`}
    >
      {title && <strong>{title} </strong>}
      {children}
    </div>
  );
}

export function ErrorNotice({ error }) {
  return error ? <Notice tone="red">{error.message}</Notice> : null;
}

export function Empty({ title, children, action }) {
  return (
    <Card className="flex flex-col items-center gap-2 px-6 py-14 text-center">
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      <p className="max-w-[46ch] text-[15px] leading-relaxed text-muted">{children}</p>
      {action && <div className="mt-3">{action}</div>}
    </Card>
  );
}

export function Loading() {
  return (
    <div role="status" className="flex animate-pulse flex-col gap-4">
      <span className="sr-only">Loading…</span>
      <div className="h-9 w-64 rounded-lg bg-line" />
      <div className="h-40 rounded-[14px] bg-line" />
    </div>
  );
}

// ---------- forms ----------

export const controlClass =
  'rounded-[10px] border border-control bg-surface text-[15px] text-ink outline-none focus:border-primary focus:ring-3 focus:ring-primary-soft';

export function Field({
  label,
  id,
  hint,
  error,
  optional,
  textarea,
  rows = 3,
  className = '',
  ...props
}) {
  const Tag = textarea ? 'textarea' : 'input';
  const note = error || hint;
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-sm font-semibold">
        {label} {optional && <span className="font-normal text-muted">(optional)</span>}
      </label>
      <Tag
        id={id}
        rows={textarea ? rows : undefined}
        aria-invalid={!!error}
        aria-describedby={note ? `${id}-note` : undefined}
        className={`${controlClass} w-full px-3.5 disabled:bg-soft disabled:text-body ${textarea ? 'resize-y py-2.5 leading-normal' : 'h-11'} ${error ? 'border-danger' : ''}`}
        {...props}
      />
      {note && (
        <span id={`${id}-note`} className={`text-[13px] ${error ? 'text-danger' : 'text-muted'}`}>
          {note}
        </span>
      )}
    </div>
  );
}

// The written part of a subject, shared by the review and catalog screens.
export function SubjectSheet({ subject }) {
  const sections = [
    ['Description', subject.description],
    ['Problem statement', subject.problemStatement],
    ['Objectives', subject.objectives],
    ['Skills needed', subject.skills],
    ['Constraints', subject.constraints],
  ].filter(([, text]) => text);
  const technologies = subject.technologies
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  return (
    <div className="flex flex-col gap-5">
      {sections.map(([title, text]) => (
        <section key={title}>
          <h3 className="text-sm font-semibold text-muted">{title}</h3>
          <p className="mt-1 max-w-[68ch] whitespace-pre-line text-[15px] leading-relaxed">
            {text}
          </p>
        </section>
      ))}
      {technologies.length > 0 && (
        <section>
          <h3 className="text-sm font-semibold text-muted">Technologies</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {technologies.map((t) => (
              <Badge key={t}>{t}</Badge>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

// An on/off filter. It stays a real checkbox, so the keyboard and screen readers
// work as usual.
export function Switch({ label, checked, onChange }) {
  return (
    <label className="flex min-h-10 cursor-pointer select-none items-center gap-2.5 rounded-full border border-control bg-surface pl-3 pr-4 font-medium text-body transition-colors hover:border-muted has-checked:border-primary has-checked:bg-primary-soft has-checked:text-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary">
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="flex h-5 w-9 shrink-0 cursor-pointer appearance-none items-center rounded-full border border-muted px-0.5 outline-none transition-colors before:size-3.5 before:rounded-full before:bg-muted before:transition-transform checked:border-fill checked:bg-fill checked:before:translate-x-4 checked:before:bg-white motion-reduce:before:transition-none forced-colors:appearance-auto"
      />
      {label}
    </label>
  );
}
