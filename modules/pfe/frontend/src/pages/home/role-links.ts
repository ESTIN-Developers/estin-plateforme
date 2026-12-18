import type { DashboardKind } from '../../api';
import { PATHS } from '../../paths';

export interface RoleLink {
  href: string;
  label: string;
  /** Clé de `getDashboardCounters` affichée à côté du lien (nombre en attente). */
  counter?: string;
  /**
   * Ce que compte le nombre, quand le libellé du lien ne le dit pas : « 4 avec une place libre ».
   * Quand la liste le permet, le lien l'ouvre ainsi filtrée : le nombre est alors celui de la liste.
   * Deux formes quand il s'accorde : singulier (0 et 1), pluriel (`counterLabel`).
   */
  counterNoun?: string | readonly [singular: string, plural: string];
}

/** Ce que compte le nombre d'un lien, accordé : « 1 programmée », « 2 programmées » (N-7). */
export function counterLabel(link: RoleLink, count: number): string | undefined {
  const noun = link.counterNoun;
  if (noun === undefined || typeof noun === 'string') return noun;
  return count > 1 ? noun[1] : noun[0];
}

/**
 * Liens de l'accueil selon le rôle donné par le tableau de bord (`kind`, rôle le plus élevé).
 * `teacher` vaut pour l'enseignant et le chef de département (même tableau de bord, mêmes pages).
 * `administration` : la scolarité ; ses compteurs (`subjects` à vérifier, `assignments` sans
 * affectation, `projects` à programmer, `defenses` sans rapport) suivent `getDashboardCounters`.
 */
export const ROLE_LINKS: Record<DashboardKind, RoleLink[]> = {
  student: [
    // Le nombre (`subjects`) compte les sujets avec une place libre, pas les sujets complets.
    {
      href: PATHS.studentCatalog({ openOnly: true }),
      label: 'Sujets de PFE',
      counter: 'subjects',
      counterNoun: 'avec une place libre',
    },
    { href: PATHS.studentApplications, label: 'Mes candidatures', counter: 'applications' },
    { href: PATHS.studentProject, label: 'Mon PFE' },
  ],
  // Chaque nombre est celui de la liste ouverte par le lien (filtrée au besoin), ou dit ce qu'il
  // compte (`counterNoun`) quand la liste ne peut pas être filtrée ainsi.
  teacher: [
    // Le quota ne compte pas les sujets refusés ; la liste les montre.
    {
      href: PATHS.teacherSubjects,
      label: 'Mes sujets',
      counter: 'subjects',
      counterNoun: ['non refusé', 'non refusés'],
    },
    {
      href: PATHS.teacherApplications({ status: 'pending' }),
      label: 'Candidatures reçues',
      counter: 'applications',
      counterNoun: 'en attente',
    },
    { href: PATHS.teacherSupervised, label: 'Étudiants encadrés', counter: 'supervised' },
    { href: PATHS.teacherJuries, label: 'Mes jurys', counter: 'juries' },
  ],
  administration: [
    // Onglet par défaut « À vérifier » : son nombre est celui du lien.
    {
      href: PATHS.adminSubjects,
      label: 'Sujets proposés',
      counter: 'subjects',
      counterNoun: 'à vérifier',
    },
    // En attente et sans sujet : aucun filtre unique de la liste ne les réunit.
    {
      href: PATHS.adminAssignments(),
      label: 'État des affectations',
      counter: 'assignments',
      counterNoun: 'sans affectation',
    },
    {
      href: PATHS.adminProjects({ filter: 'complete' }),
      label: 'Suivi des dossiers',
      counter: 'projects',
      counterNoun: 'à programmer',
    },
    // Toute la campagne, quand la page montre un jour.
    {
      href: PATHS.adminDefenses(),
      label: 'Soutenances par jour',
      counter: 'defenses',
      counterNoun: ['programmée', 'programmées'],
    },
    { href: PATHS.adminActivityLog, label: 'Journal des opérations' },
    { href: PATHS.adminSettings, label: 'Paramètres de la campagne' },
  ],
};

/** Liens communs à tous les rôles. */
export const COMMON_LINKS: RoleLink[] = [
  { href: PATHS.notifications, label: 'Avis', counter: 'notifications' },
];
