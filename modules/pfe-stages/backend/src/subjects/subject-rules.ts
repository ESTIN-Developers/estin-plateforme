import type { FieldError } from '@estin/shell-errors';
import { BodyReader } from '../common/body.js';
import { SPECIALTIES, isSpecialty } from '../reference/specialties.js';

/** Cycle de vie d'un sujet. */
export const SUBJECT_STATUSES = [
  'draft',
  'submitted',
  'in_review',
  'approved',
  'rejected',
  'changes_requested',
  'closed',
] as const;
export type SubjectStatus = (typeof SUBJECT_STATUSES)[number];

const TRANSITIONS: Record<SubjectStatus, readonly SubjectStatus[]> = {
  draft: ['submitted'],
  // La scolarité peut décider directement, sans passer par « en vérification ».
  submitted: ['in_review', 'approved', 'rejected', 'changes_requested'],
  in_review: ['approved', 'rejected', 'changes_requested'],
  changes_requested: ['submitted'],
  // `closed` : capacité atteinte ; la place se libère si une affectation est annulée.
  approved: ['closed'],
  closed: ['approved'],
  rejected: [],
};

export const canTransition = (from: SubjectStatus, to: SubjectStatus) =>
  TRANSITIONS[from].includes(to);

/** Le contenu n'est modifiable qu'avant la soumission ou après un renvoi. */
export const isEditable = (status: SubjectStatus) =>
  status === 'draft' || status === 'changes_requested';

/** Un sujet complet reste visible : l'étudiant comprend pourquoi il ne peut plus candidater. */
export const PUBLIC_STATUSES: readonly SubjectStatus[] = ['approved', 'closed'];

/** Statuts qui occupent une des places annuelles de l'enseignant (ni brouillon, ni refusé). */
export const SLOT_STATUSES: readonly SubjectStatus[] = [
  'submitted',
  'in_review',
  'approved',
  'closed',
  'changes_requested',
];

export const DOMAINS = [
  'ai',
  'cybersecurity',
  'networks',
  'software',
  'embedded',
  'other',
] as const;

export const YEARLY_LIMIT = 3;
const LIMITS = {
  title: { min: 5, max: 200 },
  description: { min: 20, max: 5000 },
  problem: { min: 0, max: 3000 },
  objectives: { min: 0, max: 3000 },
  prerequisites: { min: 0, max: 2000 },
  constraints: { min: 0, max: 2000 },
} as const;
const MAX_TECHNOLOGIES = 10;
const MAX_TECHNOLOGY_LENGTH = 40;
const MAX_CAPACITY = 3;

/** Ce que l'enseignant rédige. */
export interface SubjectContent {
  title: string;
  description: string;
  problem: string;
  objectives: string;
  technologies: string[];
  prerequisites: string;
  constraints: string;
  domain: string | null;
  capacity: number;
  specialties: string[];
}

const CONTENT_FIELDS: readonly (keyof SubjectContent)[] = [
  'title',
  'description',
  'problem',
  'objectives',
  'technologies',
  'prerequisites',
  'constraints',
  'domain',
  'capacity',
  'specialties',
];

/** Longueur en caractères (points de code), comme `char_length` de PostgreSQL. */
export const lengthOf = (text: string) => [...text].length;

function uniqueIgnoringCase(values: string[]): string[] {
  const seen = new Set<string>();
  return values.filter((value) => {
    const key = value.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Spécialités sans doublon, dans l'ordre officiel ; les inconnues restent, pour être signalées. */
function orderSpecialties(values: string[]): string[] {
  return [
    ...SPECIALTIES.filter((specialty) => values.includes(specialty)),
    ...new Set(values.filter((value) => !isSpecialty(value))),
  ];
}

/** Lit et normalise le contenu envoyé (types vérifiés, règles non). */
export function readContent(body: unknown): SubjectContent {
  const reader = new BodyReader(body, CONTENT_FIELDS);
  const content: SubjectContent = {
    title: reader.text('title'),
    description: reader.text('description'),
    problem: reader.text('problem'),
    objectives: reader.text('objectives'),
    technologies: uniqueIgnoringCase(reader.texts('technologies')),
    prerequisites: reader.text('prerequisites'),
    constraints: reader.text('constraints'),
    domain: reader.text('domain') || null,
    capacity: reader.integer('capacity', 1),
    specialties: orderSpecialties(reader.texts('specialties')),
  };
  reader.done();
  return content;
}

/** Règles de tout enregistrement ; un brouillon peut être incomplet. */
export function draftErrors(content: SubjectContent): FieldError[] {
  const errors: FieldError[] = [];
  for (const field of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
    const { min, max } = LIMITS[field];
    const length = lengthOf(content[field]);
    if (length < min) {
      errors.push({
        path: field,
        rule: length === 0 ? 'REQUIRED' : 'MIN_LENGTH',
        message: `Saisissez au moins ${min} caractères.`,
      });
    } else if (length > max) {
      errors.push({ path: field, rule: 'MAX_LENGTH', message: `${max} caractères au maximum.` });
    }
  }
  if (content.technologies.length > MAX_TECHNOLOGIES) {
    errors.push({
      path: 'technologies',
      rule: 'MAXIMUM',
      message: `${MAX_TECHNOLOGIES} technologies au maximum.`,
    });
  } else if (content.technologies.some((name) => lengthOf(name) > MAX_TECHNOLOGY_LENGTH)) {
    errors.push({
      path: 'technologies',
      rule: 'MAX_LENGTH',
      message: `${MAX_TECHNOLOGY_LENGTH} caractères au maximum par technologie.`,
    });
  }
  if (content.domain !== null && !(DOMAINS as readonly string[]).includes(content.domain)) {
    errors.push({ path: 'domain', rule: 'NOT_ALLOWED', message: 'Ce domaine est inconnu.' });
  }
  if (!content.specialties.every(isSpecialty)) {
    errors.push({
      path: 'specialties',
      rule: 'NOT_ALLOWED',
      message: 'Une des spécialités est inconnue.',
    });
  }
  if (content.capacity < 1 || content.capacity > MAX_CAPACITY) {
    errors.push({
      path: 'capacity',
      rule: content.capacity < 1 ? 'MINIMUM' : 'MAXIMUM',
      message: `Le nombre de places va de 1 à ${MAX_CAPACITY}.`,
    });
  }
  return errors;
}

/** Ajoute ce dont la scolarité a besoin pour vérifier un sujet. */
export function submissionErrors(content: SubjectContent): FieldError[] {
  const errors = draftErrors(content);
  const missing: [keyof SubjectContent, boolean, string][] = [
    ['problem', content.problem === '', 'Décrivez la problématique.'],
    ['objectives', content.objectives === '', 'Indiquez les objectifs.'],
    ['domain', content.domain === null, 'Choisissez un domaine.'],
    ['technologies', content.technologies.length === 0, 'Indiquez au moins une technologie.'],
    ['specialties', content.specialties.length === 0, 'Choisissez au moins une spécialité.'],
  ];
  for (const [path, isMissing, message] of missing) {
    if (isMissing && !errors.some((error) => error.path === path)) {
      errors.push({ path, rule: 'REQUIRED', message });
    }
  }
  return errors;
}

export const DECISIONS = {
  approval: { status: 'approved', reasonRequired: false },
  rejection: { status: 'rejected', reasonRequired: true },
  change_request: { status: 'changes_requested', reasonRequired: true },
} as const satisfies Record<string, { status: SubjectStatus; reasonRequired: boolean }>;
export type DecisionKind = keyof typeof DECISIONS;

const REASON = { min: 10, max: 2000 };

/** Lit une décision de la scolarité : refuser ou renvoyer un sujet exige un motif. */
export function readDecision(body: unknown): { decision: DecisionKind; reason: string | null } {
  const reader = new BodyReader(body, ['decision', 'reason']);
  const decision = reader.text('decision');
  const reason = reader.text('reason');
  if (!Object.hasOwn(DECISIONS, decision)) {
    reader.errors.push({
      path: 'decision',
      rule: 'NOT_ALLOWED',
      message: 'Choisissez « valider », « refuser » ou « renvoyer ».',
    });
  } else if (reason === '' && DECISIONS[decision as DecisionKind].reasonRequired) {
    reader.errors.push({ path: 'reason', rule: 'REQUIRED', message: 'Indiquez un motif.' });
  } else if (reason !== '' && lengthOf(reason) < REASON.min) {
    reader.errors.push({
      path: 'reason',
      rule: 'MIN_LENGTH',
      message: `Le motif doit contenir au moins ${REASON.min} caractères.`,
    });
  } else if (lengthOf(reason) > REASON.max) {
    reader.errors.push({
      path: 'reason',
      rule: 'MAX_LENGTH',
      message: `${REASON.max} caractères au maximum.`,
    });
  }
  reader.done();
  return { decision: decision as DecisionKind, reason: reason || null };
}
