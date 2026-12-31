import { useEffect, useSyncExternalStore } from 'react';
import Icon from './components/icons.jsx';

// The theme follows the computer until the user chooses one. The first value is
// set by a small script in index.html, so the page never flashes in the wrong colours.
const KEY = 'pfe.theme';
const root = document.documentElement;

function watch(changed) {
  const observer = new MutationObserver(changed);
  observer.observe(root, { attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}

// The theme on screen now: 'light' or 'dark'.
export const useTheme = () => useSyncExternalStore(watch, () => root.dataset.theme);

export function ThemeToggle({ className = '' }) {
  const theme = useTheme();

  useEffect(() => {
    const system = window.matchMedia('(prefers-color-scheme: dark)');
    const follow = () => {
      if (!localStorage.getItem(KEY)) apply(system.matches ? 'dark' : 'light');
    };
    system.addEventListener('change', follow);
    return () => system.removeEventListener('change', follow);
  }, []);

  function apply(next) {
    root.dataset.theme = next;
  }

  function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem(KEY, next);
    apply(next);
  }

  const label = theme === 'dark' ? 'Use light mode' : 'Use dark mode';
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className={`flex size-10 shrink-0 items-center justify-center rounded-[9px] text-body hover:bg-page ${className}`}
    >
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
    </button>
  );
}
