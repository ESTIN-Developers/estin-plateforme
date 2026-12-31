import { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Logo from '../components/Logo.jsx';

const STATE = 'pfe.platform-state';
const framed = window.self !== window.top; // our site is shown inside the platform

// Sign in with the ESTIN platform (US-01). Opened without parameters, this page
// sends the person to the platform, which sends them back here with a code.
// Inside the platform, nothing is asked: its sign-in page cannot open in a frame.
export default function PlatformSignIn() {
  const { signIn, forget } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const started = useRef(false); // a code works once, and React runs effects twice in development

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    document.title = 'Signing in · PFE platform';

    async function leave() {
      if (!(await api('/auth/options')).platform) return navigate('/sign-in', { replace: true });
      forget(); // the person on the platform may not be the last one who used our site
      const { state, url } = await api('/auth/platform/start', {
        method: 'POST',
        body: { silent: framed },
      });
      sessionStorage.setItem(STATE, state);
      window.location.replace(url);
    }

    async function comeBack() {
      const expected = sessionStorage.getItem(STATE);
      sessionStorage.removeItem(STATE);
      if (!expected || params.get('state') !== expected)
        throw new Error('This sign-in was not started here. Try again.');
      if (params.get('error')) {
        // In a frame, the browser may hide the platform's session from us. A new tab always works.
        if (framed)
          throw Object.assign(
            new Error('The platform could not confirm your account inside this page.'),
            { newTab: true },
          );
        throw new Error('The platform did not confirm your account. Try again.');
      }
      const answer = await signIn({ state: expected, code: params.get('code') });
      navigate(answer.home ?? '/sign-in', { replace: true, state: { choice: answer.choice } });
    }

    (params.has('state') ? comeBack() : leave()).catch((err) =>
      navigate('/sign-in', {
        replace: true,
        state: { platformError: { message: err.message, newTab: err.newTab } },
      }),
    );
  }, [params, navigate, signIn, forget]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-5">
      <Logo className="size-12" />
      <p role="status" className="text-[15px] text-muted">
        Signing you in…
      </p>
    </main>
  );
}
