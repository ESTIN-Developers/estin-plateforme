import type { ModulePage as ShellModulePage } from '@estin/shell-ui';

export { matchModulePage, type ModulePageProps } from '@estin/shell-ui';

/** Valeur de `ModulePage.roles` d'une page ouverte à tout rôle du module (accueil, avis). */
export const ANY_ROLE = 'any';

/** Page de la coque, avec ses rôles (la coque ne filtre pas encore les pages par rôle). */
export interface ModulePage extends ShellModulePage {
  /**
   * Rôles de la plateforme qui ouvrent la page (un seul suffit), ou `ANY_ROLE`. Obligatoire (M-4) :
   * une page qui ne déclare rien n'est pas ouverte par défaut. L'API vérifie de toute façon les
   * droits de chaque appel.
   */
  roles: readonly string[] | typeof ANY_ROLE;
}

/** La personne (ses rôles) peut-elle ouvrir la page ? Sans déclaration valable, elle reste fermée. */
export function pageAllows(page: Pick<ModulePage, 'roles'>, roles: readonly string[]): boolean {
  if (page.roles === ANY_ROLE) return true;
  return Array.isArray(page.roles) && page.roles.some((role) => roles.includes(role));
}
