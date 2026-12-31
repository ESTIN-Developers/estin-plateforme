import { useEffect, useRef, useState } from 'react';
import { useTheme } from '../theme.jsx';

const SCRIPT = 'https://accounts.google.com/gsi/client?hl=en';
let loading;

// Loads Google's script once, and only when the button is shown.
function loadGoogle() {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.onload = () => resolve(window.google.accounts.id);
    script.onerror = () => {
      loading = undefined; // so the next visit tries again
      reject(
        new Error(
          'Google cannot be reached. Check your internet connection, then reload the page.',
        ),
      );
    };
    document.head.append(script);
  });
  return loading;
}

// The official "Sign in with Google" button. onCredential receives the ID
// token, which the server checks: nothing is decided here. Google draws the
// button, so we can only choose between its own looks: one for each theme.
export default function GoogleButton({ clientId, onCredential }) {
  const place = useRef(null);
  const latest = useRef(onCredential);
  latest.current = onCredential;
  const theme = useTheme();
  const [google, setGoogle] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let gone = false;
    loadGoogle().then(
      (api) => {
        if (gone) return;
        api.initialize({
          client_id: clientId,
          hd: 'estin.dz', // only a hint for the account list; the server checks the domain
          callback: (answer) => latest.current(answer.credential),
        });
        setGoogle(api);
      },
      (err) => !gone && setError(err.message),
    );
    return () => {
      gone = true;
    };
  }, [clientId]);

  useEffect(() => {
    if (!google) return;
    place.current.replaceChildren();
    google.renderButton(place.current, {
      theme: theme === 'dark' ? 'outline_dark' : 'outline',
      size: 'large',
      text: 'signin_with',
      logo_alignment: 'center',
      locale: 'en',
      width: Math.min(400, place.current.clientWidth), // 400 is Google's maximum
    });
  }, [google, theme]);

  if (error)
    return (
      <p role="alert" className="text-sm text-danger">
        {error}
      </p>
    );
  // Google's frame is light: without this, it gets a white box in dark mode.
  return <div ref={place} className="h-10" style={{ colorScheme: 'light' }} />;
}
