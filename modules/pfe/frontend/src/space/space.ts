import { PATHS } from '../paths';
import { COMMON_LINKS, ROLE_LINKS, type RoleLink } from '../pages/home/role-links';
import type { DashboardKind } from '../api';

export interface Space {
  label: string;
  links: readonly Pick<RoleLink, 'href' | 'label'>[];
}

const LABELS: Record<DashboardKind, string> = {
  student: 'Espace étudiant',
  teacher: 'Espace enseignant',
  administration: 'Espace scolarité',
};

/** Espace d'une personne : son rôle le plus élevé, comme le tableau de bord de l'API. */
export function spaceKindOf(roles: readonly string[]): DashboardKind | undefined {
  if (roles.includes('administration')) return 'administration';
  if (roles.includes('teacher') || roles.includes('department-head')) return 'teacher';
  return roles.includes('student') ? 'student' : undefined;
}

/** Pages de l'espace d'une personne, ou `undefined` sans rôle du module. */
export function spaceOf(roles: readonly string[]): Space | undefined {
  const kind = spaceKindOf(roles);
  if (!kind) return undefined;
  return {
    label: LABELS[kind],
    links: [{ href: PATHS.home, label: 'Accueil PFE' }, ...ROLE_LINKS[kind], ...COMMON_LINKS],
  };
}
