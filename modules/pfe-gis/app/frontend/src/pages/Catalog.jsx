import { useEffect, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import Icon from '../components/icons.jsx';
import Select from '../components/Select.jsx';
import {
  Badge,
  Button,
  Card,
  Empty,
  ErrorNotice,
  Loading,
  PageHeader,
  Places,
  Switch,
  controlClass,
} from '../components/ui.jsx';
import { plural } from '../format.js';
import { useLoad } from '../useLoad.js';

const SORTS = {
  title: ['Title', (a, b) => a.title.localeCompare(b.title)],
  places: ['Places left', (a, b) => b.remainingPlaces - a.remainingPlaces],
};

// UI-3 · Subject catalog (US-08). The search is kept in the address, so the
// Back button returns to the same results and the address can be shared.
export default function Catalog() {
  const { user } = useAuth();
  const student = user.role === 'ETUDIANT';
  const { data: subjects, error, loading } = useLoad('/catalog');
  const mine = useLoad(student ? '/student/applications' : null);
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const domain = params.get('domain') ?? '';
  const sort = params.get('sort') ?? '';
  const open = params.get('open') === '1';
  const search = useRef(null);

  function set(key, value) {
    setParams(
      (p) => {
        if (value) p.set(key, value);
        else p.delete(key);
        return p;
      },
      { replace: true },
    );
  }

  // Press "/" to go straight to the search box.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))
        return;
      e.preventDefault();
      search.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const applied = useMemo(
    () =>
      new Set((mine.data ?? []).filter((a) => a.status !== 'WITHDRAWN').map((a) => a.subjectId)),
    [mine.data],
  );
  if (loading && !subjects) return <Loading />;
  if (error) return <ErrorNotice error={error} />;

  const words = query.trim().toLowerCase();
  const shown = subjects.filter(
    (s) =>
      (!domain || s.domain === domain) &&
      (!open || !s.full) &&
      [s.title, s.description, s.technologies, s.domain, s.supervisor.name]
        .join(' ')
        .toLowerCase()
        .includes(words),
  );
  if (SORTS[sort]) shown.sort(SORTS[sort][1]);
  const filtered = words || domain || open;

  return (
    <>
      <PageHeader
        title="Subject catalog"
        subtitle={
          student
            ? 'Subjects validated for this year. You can have 3 applications at most.'
            : 'What students see: validated subjects only.'
        }
      />
      <div role="search" className="flex flex-wrap items-end gap-3">
        <label className="flex flex-[3] basis-72 flex-col gap-1.5">
          <span className="text-[13px] font-semibold text-muted">Search</span>
          <span className="group relative">
            <Icon name="search" className="absolute left-3.5 top-3.5 size-4 text-muted" />
            <input
              ref={search}
              type="search"
              value={query}
              onChange={(e) => set('q', e.target.value)}
              placeholder="Title, technology or teacher"
              className={`${controlClass} h-11 w-full pl-10 pr-10`}
            />
            {!query && (
              <kbd
                title="Press / to search"
                className="absolute right-3 top-2.5 hidden size-6 items-center justify-center rounded-md border border-line font-sans text-xs text-muted group-focus-within:hidden lg:flex"
              >
                /
              </kbd>
            )}
          </span>
        </label>
        <Select
          label="Domain"
          all="All domains"
          value={domain}
          onChange={(v) => set('domain', v)}
          options={[...new Set(subjects.map((s) => s.domain).filter(Boolean))].sort()}
        />
        <Select
          label="Sort by"
          all="First published"
          value={sort}
          onChange={(v) => set('sort', v)}
          options={Object.entries(SORTS).map(([value, [label]]) => [value, label])}
        />
      </div>
      <div className="-mb-2 flex min-h-8 flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <p role="status" className="text-muted">
          {plural(shown.length, 'subject', 'subjects')}
        </p>
        <Switch
          label="Only with places left"
          checked={open}
          onChange={(on) => set('open', on ? '1' : '')}
        />
        {filtered && (
          <button
            type="button"
            onClick={() => setParams({}, { replace: true })}
            className="font-semibold text-primary hover:text-primary-dark"
          >
            Clear filters
          </button>
        )}
      </div>
      {shown.length === 0 ? (
        <Empty
          title="No subject found"
          action={
            subjects.length > 0 && (
              <Button kind="secondary" onClick={() => setParams({}, { replace: true })}>
                Clear filters
              </Button>
            )
          }
        >
          {subjects.length
            ? 'Try another word, or remove a filter.'
            : 'Subjects appear here once the PFE office validates them.'}
        </Empty>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((s) => (
            <Card
              as="li"
              key={s.id}
              className="relative flex flex-col gap-2.5 p-5 transition-colors focus-within:border-primary hover:border-primary"
            >
              <div className="flex min-h-6 items-start justify-between gap-2.5">
                <span className="text-[13px] font-semibold text-muted">{s.domain}</span>
                {applied.has(s.id) && <Badge tone="blue">Applied</Badge>}
              </div>
              <h2 className="font-display text-lg font-semibold leading-snug">
                <Link
                  to={`/catalog/${s.id}`}
                  state={{ search: params.toString() }}
                  className="after:absolute after:inset-0 after:rounded-[14px]"
                >
                  {s.title}
                </Link>
              </h2>
              <p className="line-clamp-3 text-sm leading-relaxed text-body">{s.description}</p>
              <p className="text-[13px] text-muted">{s.technologies}</p>
              <div className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-3 text-[13px]">
                <span className="truncate">{s.supervisor.name}</span>
                <Places subject={s} />
              </div>
            </Card>
          ))}
        </ul>
      )}
    </>
  );
}
