import { isActive } from '@estin/shell-ui';
import { PATHS } from '../paths';
import type { Space } from './space';

/** Le lien mène-t-il à la page courante, ou à la liste dont elle est une fiche ? */
function isCurrent(href: string, currentPath: string): boolean {
  const path = href.split('?')[0] ?? href;
  return path === PATHS.home ? currentPath === path : isActive(path, currentPath);
}

/**
 * Pages de l'espace, au-dessus de la page : le menu de la coque n'a qu'une entrée par module.
 * `currentPath` : chemin déclaré de la page (`/pfe/etudiant/sujets/:ref`).
 */
export function SpaceNav({ space, currentPath }: { space: Space; currentPath: string }) {
  return (
    <nav
      aria-label={space.label}
      style={{
        borderBottom: '1px solid var(--ds-color-border)',
        marginBottom: 'var(--ds-space-6)',
      }}
    >
      <ul
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0 var(--ds-space-6)',
          listStyle: 'none',
          margin: 0,
          padding: 0,
        }}
      >
        {space.links.map(({ href, label }) => {
          const current = isCurrent(href, currentPath);
          return (
            <li key={href}>
              <a
                href={href}
                aria-current={current ? 'page' : undefined}
                style={{
                  display: 'block',
                  padding: 'var(--ds-space-2) 0',
                  color: current ? 'var(--ds-color-primary)' : 'var(--ds-color-text)',
                  fontWeight: current ? 600 : undefined,
                  textDecoration: 'none',
                  borderBottom: `3px solid ${current ? 'var(--ds-color-primary)' : 'transparent'}`,
                }}
              >
                {label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
