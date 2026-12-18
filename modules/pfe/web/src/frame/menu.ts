import { COMMON_LINKS, PATHS, ROLE_LINKS, counterLabel } from '@estin/pfe-frontend';
import type { SpaceKind } from '../auth/user';

/** Entrée du menu de gauche, avec le nombre d'éléments en attente quand l'API le donne. */
export interface MenuEntry {
  href: string;
  label: string;
  count?: number;
  /** Ce que compte le nombre, accordé, lu par les lecteurs d'écran (« avec une place libre »). */
  countLabel?: string;
}

/** Nombres du menu (`GET /api/v1/pfe/dashboard/counters`). */
export type Counters = Record<string, number>;

/**
 * Menus de l'ancienne application (`components/shell.tsx`), chemins actuels. Un libellé par page :
 * celui du titre de la page, sauf titre de plus de 22 caractères (« Paramètres de la campagne »),
 * qui commence alors par le mot du menu. L'accueil garde « Accueil » (« Tableau de bord » pour la
 * scolarité). L'enseignant et le chef de département ont le même espace.
 */
const MENUS: Record<SpaceKind, { href: string; label: string }[]> = {
  student: [
    { href: PATHS.home, label: 'Accueil' },
    // Même lien que l'accueil : le nombre (sujets avec une place libre) est celui de la liste.
    { href: PATHS.studentCatalog({ openOnly: true }), label: 'Sujets de PFE' },
    { href: PATHS.studentApplications, label: 'Mes candidatures' },
    { href: PATHS.studentProject, label: 'Mon PFE' },
  ],
  teacher: [
    { href: PATHS.home, label: 'Accueil' },
    { href: PATHS.teacherSubjects, label: 'Mes sujets' },
    // Mêmes liens que l'accueil : le nombre (en attente, dossiers à programmer) est celui de la liste.
    { href: PATHS.teacherApplications({ status: 'pending' }), label: 'Candidatures reçues' },
    { href: PATHS.teacherSupervised, label: 'Étudiants encadrés' },
    { href: PATHS.teacherJuries, label: 'Mes jurys' },
  ],
  administration: [
    { href: PATHS.home, label: 'Tableau de bord' },
    { href: PATHS.adminSubjects, label: 'Sujets proposés' },
    { href: PATHS.adminAssignments(), label: 'État des affectations' },
    { href: PATHS.adminProjects({ filter: 'complete' }), label: 'Suivi des dossiers' },
    { href: PATHS.adminDefenses(), label: 'Soutenances' },
    { href: PATHS.adminActivityLog, label: 'Journal des opérations' },
    { href: PATHS.adminSettings, label: 'Paramètres' },
  ],
};

/**
 * Compteur d'une entrée : celui du lien de l'accueil du module qui mène à la même page
 * (`ROLE_LINKS`, clés de `getDashboardCounters`), avec ce qu'il compte. Pas de lien
 * correspondant, pas de nombre.
 */
const roleLink = (space: SpaceKind, href: string) =>
  ROLE_LINKS[space].find((link) => link.href === href);

const positive = (value: number | undefined) =>
  value !== undefined && Number.isFinite(value) && value > 0 ? value : undefined;

export function menuFor(space: SpaceKind, counters: Counters): MenuEntry[] {
  return MENUS[space].map(({ href, label }) => {
    const link = roleLink(space, href);
    const key = link?.counter;
    const count = positive(key === undefined ? undefined : counters[key]);
    if (count === undefined) return { href, label };
    const countLabel = link && counterLabel(link, count);
    return countLabel ? { href, label, count, countLabel } : { href, label, count };
  });
}

export const NOTIFICATIONS_HREF = PATHS.notifications;
export const HOME_HREF = PATHS.home;

/** Avis non lus (lien « Avis » de l'en-tête), s'il y en a. */
export function unreadCount(counters: Counters): number | undefined {
  const key = COMMON_LINKS.find((link) => link.href === NOTIFICATIONS_HREF)?.counter;
  return positive(key === undefined ? undefined : counters[key]);
}

/** Compteurs lus dans une réponse de l'API : seulement les nombres. */
export function parseCounters(body: unknown): Counters {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return {};
  return Object.fromEntries(
    Object.entries(body).filter(
      (entry): entry is [string, number] =>
        typeof entry[1] === 'number' && Number.isFinite(entry[1]),
    ),
  );
}
