import type { DashboardCounters } from '../../api';
import { formatNumber } from '../../format';
import { counterLabel, type RoleLink } from './role-links';

/** Liens vers les pages du rôle, avec le nombre d'éléments en attente quand l'API le donne. */
export function QuickLinks({
  links,
  counters,
}: {
  links: RoleLink[];
  counters: DashboardCounters;
}) {
  return (
    <nav aria-label="Accès rapides">
      <ul>
        {links.map((link) => {
          const count = link.counter === undefined ? undefined : counters[link.counter];
          return (
            <li key={link.href}>
              <a href={link.href}>
                {link.label}
                {count !== undefined &&
                  count > 0 &&
                  ` (${[formatNumber(count), counterLabel(link, count)].filter(Boolean).join(' ')})`}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
