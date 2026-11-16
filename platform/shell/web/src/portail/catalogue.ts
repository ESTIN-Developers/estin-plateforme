import type { ModuleManifest } from '@estin/shell-ui';
import { MODULES } from '../modules';

export type PortalIcon = 'scolarite' | 'calendrier' | 'stages' | 'pfe' | 'module';

export interface PortalEntry {
  id: string;
  label: string;
  description: string;
  icon: PortalIcon;
  /** Vrai si le module est branché dans la coque (page sous `/<id>`). */
  available: boolean;
}

/**
 * Modules métier attendus sur la plateforme, affichés « Bientôt » tant que l'équipe
 * ne les a pas branchés. Les identifiants sont ceux du guide d'intégration.
 */
const PLANNED: Omit<PortalEntry, 'available'>[] = [
  {
    id: 'scolarite',
    label: 'Scolarité',
    description: 'Inscriptions, attestations et relevés de notes.',
    icon: 'scolarite',
  },
  {
    id: 'emploi-du-temps',
    label: 'Emploi du temps',
    description: 'Séances, salles et enseignants de la semaine.',
    icon: 'calendrier',
  },
  {
    id: 'stages',
    label: 'Stages',
    description: 'Offres, candidatures et conventions de stage.',
    icon: 'stages',
  },
  {
    id: 'pfe',
    label: 'PFE',
    description: 'Sujets, encadrement et soutenances des projets de fin d’études.',
    icon: 'pfe',
  },
];

/** Catalogue du portail : modules attendus d'abord, puis les autres modules branchés. */
export function portalCatalogue(modules: ModuleManifest[] = MODULES): PortalEntry[] {
  const planned = PLANNED.map((entry) => {
    const manifest = modules.find((m) => m.id === entry.id);
    return manifest
      ? {
          ...entry,
          label: manifest.label,
          description: manifest.description ?? entry.description,
          available: true,
        }
      : { ...entry, available: false };
  });
  const others = modules
    .filter((m) => !PLANNED.some((p) => p.id === m.id))
    .map<PortalEntry>((m) => ({
      id: m.id,
      label: m.label,
      description: m.description ?? '',
      icon: 'module',
      available: true,
    }));
  return [...planned, ...others];
}

export interface Announcement {
  /** Date ISO (AAAA-MM-JJ). */
  date: string;
  title: string;
  summary: string;
}

/** Annonces de démonstration (fictives) en attendant un module d'actualités. */
export const ANNOUNCEMENTS: Announcement[] = [
  {
    date: '2026-10-30',
    title: 'Mise en ligne du portail',
    summary: 'Le portail donne accès aux modules au fur et à mesure de leur branchement.',
  },
  {
    date: '2026-10-29',
    title: 'Fin du Sprint 0',
    summary: 'Identité, référentiel et coque sont en place ; les modules métier démarrent.',
  },
  {
    date: '2026-10-27',
    title: 'Maintenance planifiée',
    summary: 'Interruption de courte durée le samedi matin pour la mise à jour des serveurs.',
  },
];

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('fr-DZ', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`));
}

/** Adresse de connexion. Le flux PKCE de P1 (client `estin-shell`) partira de cette page. */
export const LOGIN_HREF = '/connexion';

export const OFFICIAL_SITE_URL = 'https://estin.dz/';
