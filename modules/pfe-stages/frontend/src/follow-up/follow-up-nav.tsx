import { pagePath } from '../lib/paths';
import styles from '../ui/ui.module.css';

const PAGES = [
  { path: '/suivi', label: 'Indicateurs' },
  { path: '/suivi/sujets', label: 'Sujets à surveiller' },
  { path: '/suivi/affectations', label: 'Récapitulatif des affectations' },
] as const;

export function FollowUpNav({ current }: { current: (typeof PAGES)[number]['path'] }) {
  return (
    <nav className={styles.nav} aria-label="Rubriques du suivi">
      {PAGES.map(({ path, label }) => (
        <a key={path} href={pagePath(path)} aria-current={path === current ? 'page' : undefined}>
          {label}
        </a>
      ))}
    </nav>
  );
}
