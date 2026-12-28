import { pagePath } from '../lib/paths';
import { isAdmin, isStudent, isTeacher, type Session } from '../lib/session';
import styles from './ui.module.css';

/** Sections ouvertes à la personne ; chaque fonctionnalité ajoute la sienne ici. */
function sectionsFor(session: Session) {
  return [
    { path: '', label: 'Accueil' },
    { path: '/sujets', label: isTeacher(session) && !isAdmin(session) ? 'Mes sujets' : 'Sujets' },
    { path: '/candidatures', label: 'Candidatures' },
    ...(isTeacher(session) || isAdmin(session)
      ? [{ path: '/affectations', label: 'Affectations' }]
      : []),
    { path: '/stages', label: isStudent(session) ? 'Mon stage' : 'Stages' },
    { path: '/dossiers', label: isStudent(session) ? 'Mon dossier' : 'Dossiers' },
    { path: '/soutenances', label: isStudent(session) ? 'Ma soutenance' : 'Soutenances' },
    ...(isAdmin(session)
      ? [
          { path: '/suivi', label: 'Suivi' },
          { path: '/journal', label: 'Journal' },
          { path: '/archives', label: 'Archives' },
        ]
      : []),
    { path: '/avis', label: 'Avis' },
  ];
}

export function ModuleNav({
  session,
  current,
  unreadCount,
}: {
  session: Session | undefined;
  /** Chemin de la section affichée : `''`, `/sujets`. */
  current: string;
  unreadCount: number;
}) {
  return (
    <nav className={styles.nav} aria-label="PFE et stages">
      {session &&
        sectionsFor(session).map((section) => (
          <a
            key={section.path}
            href={pagePath(section.path)}
            aria-current={section.path === current ? 'page' : undefined}
          >
            {section.label}
            {section.path === '/avis' && unreadCount > 0 && ` (${unreadCount})`}
          </a>
        ))}
    </nav>
  );
}
