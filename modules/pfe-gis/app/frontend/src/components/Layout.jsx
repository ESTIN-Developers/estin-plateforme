import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ThemeToggle } from '../theme.jsx';
import { useToast } from '../toast.jsx';
import { useRefresh } from '../useRefresh.js';
import { LeaveDialog, hasUnsavedText } from '../useUnsaved.jsx';
import Icon from './icons.jsx';
import Logo from './Logo.jsx';
import { Avatar } from './ui.jsx';

const MENUS = {
  ENSEIGNANT: {
    roleName: 'Teacher',
    links: [
      {
        to: '/teacher/subjects',
        text: 'My subjects',
        icon: 'subjects',
        active: (p) => p.startsWith('/teacher/subjects') && p !== '/teacher/subjects/new',
      },
      { to: '/teacher/subjects/new', text: 'New subject', icon: 'add' },
      { to: '/teacher/students', text: 'My students', icon: 'files' },
      { to: '/defenses', text: 'Defenses', icon: 'defense' },
    ],
  },
  ETUDIANT: {
    roleName: 'Student',
    links: [
      { to: '/catalog', text: 'Subject catalog', icon: 'catalog' },
      {
        to: '/student/applications',
        text: 'My applications',
        icon: 'applications',
        count: 'pending',
      },
      { to: '/student/pfe', text: 'My PFE', icon: 'pfe' },
    ],
  },
  ADMIN_PFE: {
    roleName: 'Administrator',
    links: [
      { to: '/admin/review', text: 'Subjects to review', icon: 'review', count: 'review' },
      { to: '/admin/overview', text: 'Overview', icon: 'overview' },
      { to: '/admin/report', text: 'Assignment report', icon: 'report' },
      { to: '/admin/files', text: 'PFE files', icon: 'files' },
      { to: '/defenses', text: 'Defenses', icon: 'defense' },
      { to: '/catalog', text: 'Subject catalog', icon: 'catalog' },
      { to: '/admin/history', text: 'History', icon: 'history' },
    ],
  },
};

// Small counters next to menu entries, refreshed on every navigation and return.
function useCounts(role, location) {
  const [counts, setCounts] = useState({});
  const load = useCallback(() => {
    if (role === 'ADMIN_PFE')
      api('/admin/subjects/review')
        .then((l) => setCounts({ review: l.length }))
        .catch(() => {});
    if (role === 'ETUDIANT')
      api('/student/applications')
        .then((l) => setCounts({ pending: l.filter((a) => a.status === 'PENDING').length }))
        .catch(() => {});
  }, [role]);
  useEffect(load, [load, location]);
  useRefresh(load);
  return counts;
}

export default function Layout() {
  const { user, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const menu = MENUS[user.role];
  const counts = useCounts(user.role, location);
  const [confirmLeave, setConfirmLeave] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
    document
      .querySelector('nav [aria-current=page]')
      ?.scrollIntoView({ inline: 'center', block: 'nearest' }); // on a phone, the menu scrolls sideways
  }, [location.pathname]);

  async function out() {
    toast(''); // the next user must not see this user's messages
    await signOut();
    navigate('/sign-in');
  }

  return (
    <div className="min-h-screen print:block lg:grid lg:grid-cols-[248px_1fr]">
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-surface px-4 py-2 font-semibold text-primary focus:not-sr-only focus:absolute focus:left-3 focus:top-3"
      >
        Skip to content
      </a>
      <div className="border-b border-line bg-surface print:hidden lg:sticky lg:top-0 lg:h-screen lg:border-b-0 lg:border-r">
        <div className="flex h-16 items-center px-5">
          <Link to="/" className="flex items-center gap-2.5">
            <Logo />
            <span className="leading-tight">
              <span className="block font-display text-[15px] font-semibold">PFE platform</span>
              <span className="block text-xs text-muted">ESTIN</span>
            </span>
          </Link>
        </div>
        <nav
          aria-label="Main"
          className="flex gap-1 overflow-x-auto px-3 pb-3 [scrollbar-width:none] lg:flex-col lg:pt-3"
        >
          {menu.links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              className={({ isActive }) =>
                `flex min-h-10 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-[9px] px-3 text-sm font-semibold transition-colors ${
                  (l.active ? l.active(location.pathname) : isActive)
                    ? 'bg-primary-soft text-primary'
                    : 'text-body hover:bg-page'
                }`
              }
            >
              <Icon name={l.icon} />
              {l.text}
              {counts[l.count] > 0 && (
                <span className="ml-auto rounded-full bg-fill px-2 py-px text-xs font-semibold tabular-nums text-white">
                  {counts[l.count]}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
      </div>
      <div className="min-w-0">
        <header className="sticky top-0 z-40 flex print:hidden min-h-16 items-center justify-between gap-3 border-b border-line bg-surface px-5 lg:px-8">
          <span className="hidden text-sm text-muted sm:block">
            Academic year <strong className="font-semibold text-ink">2026–2027</strong>
          </span>
          <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:flex-none">
            <Avatar name={user.name} />
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-sm font-semibold">{user.name}</span>
              <span className="block text-xs text-muted">
                {menu.roleName}
                {user.program && ` · ${user.program} ${user.group}`}
              </span>
            </span>
            <ThemeToggle className="ml-auto sm:ml-3" />
            <button
              type="button"
              onClick={() => (hasUnsavedText() ? setConfirmLeave(true) : out())}
              className="flex min-h-10 items-center gap-2 rounded-[9px] px-3 text-sm font-semibold text-body hover:bg-page"
            >
              <Icon name="signout" /> <span className="max-[420px]:sr-only">Sign out</span>
            </button>
            {confirmLeave && <LeaveDialog onLeave={out} onStay={() => setConfirmLeave(false)} />}
          </div>
        </header>
        <main
          id="main"
          className="mx-auto flex w-full max-w-[1080px] flex-col gap-6 px-5 py-8 print:max-w-none print:p-0 lg:px-8"
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
}
