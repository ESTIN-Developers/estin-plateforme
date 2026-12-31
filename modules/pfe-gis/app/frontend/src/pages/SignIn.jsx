import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import GoogleButton from '../components/GoogleButton.jsx';
import Logo from '../components/Logo.jsx';
import { Button, Field } from '../components/ui.jsx';
import { ThemeToggle } from '../theme.jsx';

const ROLE = { ENSEIGNANT: 'Teacher', ADMIN_PFE: 'Administrator', ETUDIANT: 'Student' };
const SPACES = [
  ['ETUDIANT', 'Find a subject and apply'],
  ['ENSEIGNANT', 'Propose subjects and choose students'],
  ['ADMIN_PFE', 'Validate subjects and follow the assignments'],
];
const DEMO = [
  ['k.benali@estin.dz', 'Karim Benali', 'Teacher'],
  ['admin.pfe@estin.dz', 'PFE Office', 'Administrator'],
  ['r.ziani@estin.dz', 'Rayan Ziani', 'Student'],
];
const STEPS = [
  ['Propose', 'A teacher writes a subject and submits it.'],
  ['Validate', 'The PFE office validates it or asks for changes.'],
  ['Apply', 'Students apply with a short motivation.'],
  ['Assign', 'The teacher chooses, and the supervision is official.'],
  ['Defend', 'Documents, then the jury and its report.'],
];

// Sign in (US-01)
export default function SignIn() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const { platformError, choice: platformChoice } = useLocation().state ?? {}; // from PlatformSignIn
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [options, setOptions] = useState(null); // the ways to sign in that this server allows
  const [choice, setChoice] = useState(platformChoice ?? null); // { name, roles, proof }: a confirmed person who has several roles
  const [other, setOther] = useState(false); // the user asked to type a demo address
  const google = options?.googleClientId;
  const demo = [
    ...DEMO.map(([address, name, role]) => ({
      proof: { email: address },
      role,
      text: `${name} · ${address}`,
    })),
    ...(options?.demoPeople ?? []).map((p) => ({
      proof: { number: p.number },
      role: ROLE[p.role],
      text: p.name,
    })),
  ];
  const typing = options?.demoAccounts && (!google || other);
  useEffect(() => {
    document.title = 'Sign in · PFE platform';
    api('/auth/options').then(setOptions, () => setOptions({ demoAccounts: true }));
  }, []);

  async function open(proof) {
    if (proof.email !== undefined) setEmail(proof.email);
    setBusy(true);
    setError('');
    try {
      const answer = await signIn(proof);
      if (answer.home) return navigate(answer.home);
      setChoice(answer.choice);
      setBusy(false);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[minmax(400px,5fr)_7fr]">
      <section className="flex flex-col justify-between gap-12 bg-navy px-6 py-7 text-white sm:px-12 lg:py-12">
        <div className="flex items-center gap-3">
          <Logo inverse className="size-12" />
          <span className="leading-tight">
            <span className="block font-display text-[17px] font-semibold">PFE platform</span>
            <span className="block text-[13px] text-navy-text">
              École Supérieure en Sciences et Technologies de l'Informatique et du Numérique
            </span>
          </span>
        </div>
        <h1 className="hidden max-w-[12ch] font-display text-5xl font-semibold leading-[1.08] tracking-tight lg:block">
          Final-year projects, from subject to defense.
        </h1>
        <ol className="hidden flex-col lg:flex">
          {STEPS.map(([name, text], i) => (
            <li key={name} className="relative flex gap-4 pb-6 last:pb-0">
              {i < STEPS.length - 1 && (
                <span className="absolute left-[13px] top-7 h-[calc(100%-28px)] w-px bg-white/25" />
              )}
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-white/40 text-[13px] font-semibold">
                {i + 1}
              </span>
              <span className="text-[15px] leading-7">
                <strong className="font-semibold">{name}.</strong>{' '}
                <span className="text-navy-text">{text}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>
      <main className="relative flex items-center justify-center px-5 py-12">
        <ThemeToggle className="absolute right-4 top-4" />
        {choice ? (
          <ChooseRole
            choice={choice}
            busy={busy}
            error={error}
            onChoose={(role) => open({ ...choice.proof, role })}
            onBack={() => {
              setChoice(null);
              setError('');
            }}
          />
        ) : (
          <div className="w-full max-w-[420px]">
            <h2 className="font-display text-[28px] font-semibold">Sign in</h2>
            <p className="mt-1 text-[15px] text-muted">
              Your school address opens the space for your role.
            </p>
            {options?.platform && (
              <section className="mt-6 rounded-[14px] border border-line bg-surface p-4">
                <h3 className="text-sm font-semibold">ESTIN platform</h3>
                <p className="mb-3.5 text-[13px] text-muted">
                  Use the same account as on the school's platform.
                </p>
                <Button onClick={() => navigate('/sign-in/platform')} className="min-h-10 w-full">
                  Sign in with the ESTIN platform
                </Button>
                {platformError && (
                  <p role="alert" className="mt-3 text-sm text-danger">
                    {platformError.message}{' '}
                    {platformError.newTab && (
                      <a
                        href="/sign-in/platform"
                        target="_blank"
                        rel="noopener"
                        className="font-semibold text-primary hover:underline"
                      >
                        Open in a new tab
                      </a>
                    )}
                  </p>
                )}
              </section>
            )}
            {google && (
              <section className="mt-6 rounded-[14px] border border-line bg-surface p-4">
                <h3 className="text-sm font-semibold">School account</h3>
                <p className="mb-3.5 text-[13px] text-muted">
                  Use the Google account that ends with @estin.dz.
                </p>
                <GoogleButton
                  clientId={google}
                  onCredential={(credential) => open({ credential })}
                />
                {error && !typing && (
                  <p role="alert" className="mt-3 text-sm text-danger">
                    {error}
                  </p>
                )}
              </section>
            )}
            {typing && (
              <form
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  open({ email });
                }}
                className="mt-5 flex flex-col gap-5"
              >
                <Field
                  id="email"
                  type="email"
                  label={google ? 'Demo address' : 'School email'}
                  placeholder="name@estin.dz"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  error={error}
                />
                <Button type="submit" disabled={busy} className="min-h-11">
                  {busy ? 'Signing in…' : 'Sign in'}
                </Button>
              </form>
            )}
            {options?.demoAccounts && (
              <section className="mt-7">
                <h3 className="text-[13px] font-semibold text-muted">Or open a demo account</h3>
                <ul className="mt-2.5 divide-y divide-line overflow-hidden rounded-[14px] border border-line bg-surface">
                  {demo.map(({ proof, role, text }) => (
                    <li key={text}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => open(proof)}
                        className="flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left hover:bg-soft focus-visible:-outline-offset-2"
                      >
                        <span className="min-w-0 leading-snug">
                          <span className="block text-sm font-semibold">{role}</span>
                          <span className="block truncate text-[13px] text-muted">{text}</span>
                        </span>
                        <span className="text-sm font-semibold text-primary">Open</span>
                      </button>
                    </li>
                  ))}
                </ul>
                {google && !typing && (
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setOther(true);
                    }}
                    className="mt-3 text-sm font-semibold text-primary hover:underline"
                  >
                    Use another demo address
                  </button>
                )}
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

// Asks a person with several roles which space to open.
function ChooseRole({ choice, busy, error, onChoose, onBack }) {
  const title = useRef(null);
  useEffect(() => title.current.focus(), []); // so a screen reader announces the question
  return (
    <div className="w-full max-w-[420px]">
      <h2 ref={title} tabIndex={-1} className="font-display text-[28px] font-semibold outline-none">
        Choose your role
      </h2>
      <p className="mt-1 text-[15px] text-muted">
        Signed in as {choice.name}. How do you want to use the platform?
      </p>
      <ul className="mt-6 divide-y divide-line overflow-hidden rounded-[14px] border border-line bg-surface">
        {SPACES.filter(([role]) => choice.roles.includes(role)).map(([role, text]) => (
          <li key={role}>
            <button
              type="button"
              disabled={busy}
              onClick={() => onChoose(role)}
              className="flex min-h-16 w-full items-center justify-between gap-3 px-4 text-left hover:bg-soft focus-visible:-outline-offset-2"
            >
              <span className="min-w-0 leading-snug">
                <span className="block text-[15px] font-semibold">{ROLE[role]}</span>
                <span className="block text-[13px] text-muted">{text}</span>
              </span>
              <span className="text-sm font-semibold text-primary">Open</span>
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={onBack}
        className="mt-4 text-sm font-semibold text-primary hover:underline"
      >
        Use another account
      </button>
    </div>
  );
}
