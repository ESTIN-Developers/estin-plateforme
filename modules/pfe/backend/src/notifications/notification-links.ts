/**
 * Liens des avis (`Notification.link`) : chemins des pages du module dans la coque (`/pfe/…`).
 * Tout lien qu'un service écrit dans un avis vient d'ici (R40) ; `notification-links.spec.ts`
 * vérifie que chacun mène à une page du frontend et qu'aucun service n'en écrit un en dur.
 */

/**
 * Pages du module, relatives à `/pfe` : copie de `modules/pfe/contracts/pages.json`, la liste unique
 * des pages (R41), dans le même ordre. `notification-links.spec.ts` vérifie que cette liste est
 * exactement celle du fichier ; le frontend vérifie que son manifeste l'est aussi (`module.spec`).
 *
 * Copie plutôt qu'import du JSON : le build du backend (`tsconfig.build.json`, `rootDir: src`)
 * refuse un fichier hors de `src`, et l'application hôte exécute `dist/` sans le dossier
 * `contracts/` ; le comportement à l'exécution reste celui d'une constante.
 */
export const MODULE_PAGE_PATHS = [
  '',
  'avis',
  'etudiant/sujets',
  'etudiant/sujets/:ref',
  'etudiant/candidatures',
  'etudiant/pfe',
  'enseignant/sujets',
  'enseignant/sujets/nouveau',
  'enseignant/sujets/:ref',
  'enseignant/candidatures',
  'enseignant/encadres',
  'enseignant/encadres/:id',
  'enseignant/jurys',
  'enseignant/jurys/:ref',
  'administration/sujets',
  'administration/sujets/:ref',
  'administration/affectations',
  'administration/dossiers',
  'administration/soutenances',
  'administration/soutenances/:ref',
  'administration/soutenances/programmer/:id',
  'administration/journal',
  'administration/parametres',
] as const;

const MODULE_BASE = '/pfe';

const page = (path: string) => `${MODULE_BASE}/${path}`;

/** Liens écrits dans les avis, par destinataire et page. */
export const NOTIFICATION_LINKS = {
  /** Étudiant : ses candidatures (décisions, refus après clôture). */
  studentApplications: page('etudiant/candidatures'),
  /** Étudiant : son dossier (affectation, pièces, soutenance, rapport, archivage). */
  studentProject: page('etudiant/pfe'),
  /** Enseignant : la fiche de son sujet (décision de la scolarité). */
  teacherSubject: (ref: string) => page(`enseignant/sujets/${encodeURIComponent(ref)}`),
  /** Enseignant : les candidatures reçues sur un sujet. */
  teacherApplications: (ref: string) =>
    `${page('enseignant/candidatures')}?sujet=${encodeURIComponent(ref)}`,
  /** Enseignant : les étudiants qu'il encadre. */
  teacherSupervised: page('enseignant/encadres'),
  /** Enseignant : les soutenances où il siège. */
  teacherJuries: page('enseignant/jurys'),
} as const;

/** Vrai si le lien mène à une page du module : `/pfe/<chemin>` (paramètres de requête permis). */
export function isModulePageLink(link: string): boolean {
  // `/pfe` seul, ou suivi d'un chemin, d'une requête ou d'un fragment (pas `/pfeautre`).
  if (!/^\/pfe(?=$|[/?#])/.test(link)) return false;
  const path = link
    .slice(MODULE_BASE.length)
    .replace(/[?#].*$/, '')
    .replace(/^\/|\/$/g, '');
  const segments = path === '' ? [] : path.split('/');
  return MODULE_PAGE_PATHS.some((pattern) => {
    const parts = pattern === '' ? [] : pattern.split('/');
    return (
      parts.length === segments.length &&
      parts.every((part, index) => {
        const segment = segments[index] ?? '';
        return part.startsWith(':') ? segment.length > 0 : part === segment;
      })
    );
  });
}
