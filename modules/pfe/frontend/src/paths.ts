/** Chemins des pages du module, sous `/pfe` (la coque affiche `/<id>/<chemin>`). */
export const MODULE_BASE = '/pfe';

export const pfePath = (path = '') => (path ? `${MODULE_BASE}/${path}` : MODULE_BASE);

/** `?a=1&b=x` sans les valeurs absentes ou vides. */
function withQuery(path: string, params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) search.append(key, value);
  const text = search.toString();
  return text ? `${path}?${text}` : path;
}

/** Valeur de `?places=` du catalogue : seulement les sujets avec une place libre. */
export const OPEN_PLACES = 'libres';

/** Confirmation affichée par la liste des sujets après un enregistrement ou une suppression. */
export type SubjectOutcome = 'soumis' | 'brouillon' | 'modifie' | 'supprime';

/** Confirmation affichée par la page d'une soutenance après sa programmation ou son déplacement. */
export type DefenseOutcome = 'programmee' | 'deplacee';

export const PATHS = {
  home: pfePath(),
  notifications: pfePath('avis'),
  studentSubjects: pfePath('etudiant/sujets'),
  /**
   * Catalogue filtré (`?q=`, `?domaine=`, `?places=libres`) ; `places=libres` : seulement les sujets
   * avec une place libre, ceux que compte le nombre de l'accueil et du menu.
   */
  studentCatalog: (filters: { q?: string; domain?: string; openOnly?: boolean } = {}) =>
    withQuery(pfePath('etudiant/sujets'), {
      q: filters.q,
      domaine: filters.domain,
      places: filters.openOnly ? OPEN_PLACES : undefined,
    }),
  studentSubject: (ref: string) => pfePath(`etudiant/sujets/${encodeURIComponent(ref)}`),
  studentApplications: pfePath('etudiant/candidatures'),
  studentProject: pfePath('etudiant/pfe'),
  // Enseignant et chef de département (mêmes pages).
  teacherSubjects: pfePath('enseignant/sujets'),
  /** Liste des sujets avec la confirmation d'une opération (`?soumis=<cote>`…). */
  teacherSubjectsAfter: (outcome: SubjectOutcome, ref: string) =>
    withQuery(pfePath('enseignant/sujets'), { [outcome]: ref }),
  teacherNewSubject: pfePath('enseignant/sujets/nouveau'),
  teacherSubject: (ref: string) => pfePath(`enseignant/sujets/${encodeURIComponent(ref)}`),
  /** Candidatures reçues, filtrées par cote du sujet (`?sujet=`) et statut (`?statut=`). */
  teacherApplications: (filters: { subjectRef?: string; status?: string } = {}) =>
    withQuery(pfePath('enseignant/candidatures'), {
      sujet: filters.subjectRef,
      statut: filters.status,
    }),
  teacherSupervised: pfePath('enseignant/encadres'),
  teacherProject: (projectId: number) => pfePath(`enseignant/encadres/${projectId}`),
  teacherJuries: pfePath('enseignant/jurys'),
  teacherDefense: (ref: string) => pfePath(`enseignant/jurys/${encodeURIComponent(ref)}`),
  // Scolarité.
  adminSubjects: pfePath('administration/sujets'),
  adminSubject: (ref: string) => pfePath(`administration/sujets/${encodeURIComponent(ref)}`),
  /** État des affectations, filtré par état (`?etat=unassigned`, liens de l'accueil). */
  adminAssignments: (filters: { state?: string } = {}) =>
    withQuery(pfePath('administration/affectations'), { etat: filters.state }),
  /** Suivi des dossiers, filtré (`?filtre=complete`, liens de l'accueil). */
  adminProjects: (filters: { filter?: string } = {}) =>
    withQuery(pfePath('administration/dossiers'), { filtre: filters.filter }),
  /** Planning d'un jour (`?date=`), avec la confirmation d'une annulation (`?annulee=<cote>`). */
  adminDefenses: (options: { date?: string; cancelled?: string } = {}) =>
    withQuery(pfePath('administration/soutenances'), {
      date: options.date,
      annulee: options.cancelled,
    }),
  /** Soutenance, avec la confirmation de sa programmation ou de son déplacement (`?programmee=1`). */
  adminDefense: (ref: string, outcome?: DefenseOutcome) =>
    withQuery(pfePath(`administration/soutenances/${encodeURIComponent(ref)}`), {
      ...(outcome ? { [outcome]: '1' } : {}),
    }),
  /** Programmation (ou déplacement) de la soutenance d'un dossier. */
  adminSchedule: (projectId: number) =>
    pfePath(`administration/soutenances/programmer/${projectId}`),
  adminActivityLog: pfePath('administration/journal'),
  adminSettings: pfePath('administration/parametres'),
} as const;

/**
 * Lien d'un avis : seulement un chemin du module (`/pfe/…`), jamais une autre origine ni un
 * `javascript:` venu des données.
 */
export function safeModuleLink(link: string | null | undefined): string | null {
  return link && /^\/pfe(\/|$|\?)/.test(link) && !link.startsWith('//') ? link : null;
}
