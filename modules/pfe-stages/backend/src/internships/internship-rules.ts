import type { FieldError } from '@estin/shell-errors';
import { BodyReader } from '../common/body.js';
import { assertValid, validationFailed } from '../common/errors.js';
import { lengthOf } from '../subjects/subject-rules.js';

/** submitted → approved | rejected (scolarité) ; submitted → withdrawn (étudiant). */
export const INTERNSHIP_STATUSES = ['submitted', 'approved', 'rejected', 'withdrawn'] as const;
export type InternshipStatus = (typeof INTERNSHIP_STATUSES)[number];

/** Un seul stage par PFE (convention, art. 10) : une déclaration refusée ou retirée ne compte pas. */
export const OPEN_STATUSES: readonly InternshipStatus[] = ['submitted', 'approved'];

/** Pays de l'ESTIN ; un stage ailleurs demande un accord de partenariat (convention, art. 2). */
export const HOME_COUNTRY = 'DZ';

/** « Un stage d'une durée de quatre à six mois » (guide de l'étudiant de l'ESTIN). */
const MIN_MONTHS = 4;
const MAX_MONTHS = 6;

const TEXT_LIMITS = {
  organizationName: { min: 2, max: 200 },
  organizationAddress: { min: 5, max: 500 },
  representativeName: { min: 2, max: 200 },
  coSupervisorName: { min: 2, max: 120 },
  coSupervisorPosition: { min: 0, max: 120 },
  topic: { min: 5, max: 200 },
  workProgram: { min: 20, max: 3000 },
} as const;

interface Format {
  max: number;
  pattern: RegExp;
  message: string;
}

const PHONE: Format = {
  max: 30,
  pattern: /^[0-9+ ().-]{6,30}$/,
  message: 'Saisissez un numéro de 6 à 30 chiffres, espaces ou signes + ( ) . -',
};

// Une adresse seule, de n'importe quel domaine : « Nom <a@b.dz> » est refusé.
const ATOM = String.raw`[^\s@<>()\[\]\\,;:".]+`;
const EMAIL: Format = {
  max: 254,
  pattern: new RegExp(String.raw`^${ATOM}(\.${ATOM})*@${ATOM}(\.${ATOM})*$`),
  message: 'Saisissez une adresse électronique, par exemple nom@entreprise.dz.',
};

/** Ce que l'étudiant déclare : les blancs de la convention que la plateforme ne connaît pas. */
export interface InternshipContent {
  organizationName: string;
  organizationAddress: string;
  organizationCountry: string;
  representativeName: string;
  organizationPhone: string;
  organizationEmail: string;
  coSupervisorName: string;
  coSupervisorPosition: string;
  coSupervisorEmail: string;
  coSupervisorPhone: string;
  topic: string;
  workProgram: string;
  /** `YYYY-MM-DD`. */
  startsOn: string;
  /** Dernier jour, inclus. */
  endsOn: string;
  confidentialReport: boolean;
}

const CONTENT_FIELDS: readonly (keyof InternshipContent)[] = [
  'organizationName',
  'organizationAddress',
  'organizationCountry',
  'representativeName',
  'organizationPhone',
  'organizationEmail',
  'coSupervisorName',
  'coSupervisorPosition',
  'coSupervisorEmail',
  'coSupervisorPhone',
  'topic',
  'workProgram',
  'startsOn',
  'endsOn',
  'confidentialReport',
];

/** Booléen facultatif, faux s'il est absent ; `body` est déjà vérifié par son `BodyReader`. */
function readFlag(body: unknown, path: string, errors: FieldError[]): boolean {
  const value = (body as Record<string, unknown>)[path];
  if (value === undefined || value === null) return false;
  if (typeof value === 'boolean') return value;
  errors.push({ path, rule: 'TYPE', message: 'Ce champ doit être vrai ou faux.' });
  return false;
}

/** Lit et normalise la déclaration envoyée (types vérifiés, règles non). */
export function readContent(body: unknown): InternshipContent {
  const reader = new BodyReader(body, CONTENT_FIELDS);
  const content: InternshipContent = {
    organizationName: reader.text('organizationName'),
    organizationAddress: reader.text('organizationAddress'),
    organizationCountry: reader.text('organizationCountry') || HOME_COUNTRY,
    representativeName: reader.text('representativeName'),
    organizationPhone: reader.text('organizationPhone'),
    organizationEmail: reader.text('organizationEmail'),
    coSupervisorName: reader.text('coSupervisorName'),
    coSupervisorPosition: reader.text('coSupervisorPosition'),
    coSupervisorEmail: reader.text('coSupervisorEmail'),
    coSupervisorPhone: reader.text('coSupervisorPhone'),
    topic: reader.text('topic'),
    workProgram: reader.text('workProgram'),
    startsOn: reader.text('startsOn'),
    endsOn: reader.text('endsOn'),
    confidentialReport: readFlag(body, 'confidentialReport', reader.errors),
  };
  reader.done();
  return content;
}

const required = (path: string): FieldError => ({
  path,
  rule: 'REQUIRED',
  message: 'Ce champ est obligatoire.',
});

function lengthErrors(path: string, value: string, min: number, max: number): FieldError[] {
  const length = lengthOf(value);
  if (length === 0 && min > 0) return [required(path)];
  if (length < min) {
    return [{ path, rule: 'MIN_LENGTH', message: `Saisissez au moins ${min} caractères.` }];
  }
  if (length > max) return [{ path, rule: 'MAX_LENGTH', message: `${max} caractères au maximum.` }];
  return [];
}

/** Règles d'un champ facultatif à format imposé ; vide, il est accepté. */
function formatErrors(
  path: string,
  value: string,
  { max, pattern, message }: Format,
): FieldError[] {
  if (value === '') return [];
  if (lengthOf(value) > max) return lengthErrors(path, value, 0, max);
  return pattern.test(value) ? [] : [{ path, rule: 'FORMAT', message }];
}

/** Le jour à minuit UTC, comme Prisma lit et écrit une colonne `date` ; `null` s'il n'existe pas. */
export function parseDay(text: string): Date | null {
  if (!/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(text)) return null;
  const day = new Date(`${text}T00:00:00Z`);
  // `Date` reporte le 30 février au 2 mars : on exige de retrouver le texte reçu.
  return !Number.isNaN(day.getTime()) && formatDay(day) === text ? day : null;
}

export const formatDay = (day: Date) => day.toISOString().slice(0, 10);

/**
 * Ajoute des mois comme `date + interval` de PostgreSQL, avec lequel la table vérifie la durée : le
 * jour est ramené à la fin du mois visé (31 août + 6 mois donne fin février, pas début mars).
 */
function addMonths(day: Date, months: number): Date {
  const result = new Date(day);
  result.setUTCMonth(result.getUTCMonth() + months);
  if (result.getUTCDate() !== day.getUTCDate()) result.setUTCDate(0);
  return result;
}

/**
 * `endsOn` est le dernier jour, inclus (du 1er février au 31 mai, quatre mois) : c'est son lendemain
 * qui doit tomber entre quatre et six mois après le début.
 */
function durationErrors(startsOn: Date, endsOn: Date): FieldError[] {
  const dayAfter = new Date(endsOn);
  dayAfter.setUTCDate(dayAfter.getUTCDate() + 1);
  if (dayAfter < addMonths(startsOn, MIN_MONTHS)) {
    const message = `Le stage dure au moins ${MIN_MONTHS} mois : choisissez une fin plus tardive.`;
    return [{ path: 'endsOn', rule: 'MINIMUM', message }];
  }
  if (dayAfter > addMonths(startsOn, MAX_MONTHS)) {
    const message = `Le stage dure au plus ${MAX_MONTHS} mois : choisissez une fin plus proche.`;
    return [{ path: 'endsOn', rule: 'MAXIMUM', message }];
  }
  return [];
}

function periodErrors({ startsOn, endsOn }: InternshipContent): FieldError[] {
  const errors: FieldError[] = [];
  const readDay = (path: string, text: string) => {
    const day = parseDay(text);
    if (text === '') errors.push(required(path));
    else if (!day) {
      const message = 'Saisissez une date existante au format AAAA-MM-JJ.';
      errors.push({ path, rule: 'FORMAT', message });
    }
    return day;
  };
  const start = readDay('startsOn', startsOn);
  const end = readDay('endsOn', endsOn);
  return start && end ? durationErrors(start, end) : errors;
}

export function contentErrors(content: InternshipContent): FieldError[] {
  const texts = Object.keys(TEXT_LIMITS) as (keyof typeof TEXT_LIMITS)[];
  const country = /^[A-Z]{2}$/.test(content.organizationCountry)
    ? []
    : [
        {
          path: 'organizationCountry',
          rule: 'FORMAT',
          message: 'Indiquez le code du pays en deux lettres majuscules, par exemple DZ ou FR.',
        },
      ];
  return [
    ...texts.flatMap((field) => {
      const { min, max } = TEXT_LIMITS[field];
      return lengthErrors(field, content[field], min, max);
    }),
    ...country,
    ...formatErrors('organizationPhone', content.organizationPhone, PHONE),
    ...formatErrors('organizationEmail', content.organizationEmail, EMAIL),
    ...(content.coSupervisorEmail === ''
      ? [required('coSupervisorEmail')]
      : formatErrors('coSupervisorEmail', content.coSupervisorEmail, EMAIL)),
    ...formatErrors('coSupervisorPhone', content.coSupervisorPhone, PHONE),
    ...periodErrors(content),
  ];
}

const DECISION_STATUSES = { approval: 'approved', rejection: 'rejected' } as const;
const isDecision = (value: string): value is keyof typeof DECISION_STATUSES =>
  Object.hasOwn(DECISION_STATUSES, value);
const REASON = { min: 10, max: 2000 };

export interface Decision {
  status: 'approved' | 'rejected';
  /** Motif d'un refus ; `null` pour une validation, qui ignore tout motif envoyé. */
  reason: string | null;
  partnershipConfirmed: boolean;
}

/** Lit une décision de la scolarité : un refus exige un motif. */
export function readDecision(body: unknown): Decision {
  const reader = new BodyReader(body, ['decision', 'reason', 'partnershipConfirmed']);
  const decision = reader.text('decision');
  const reason = reader.text('reason');
  const partnershipConfirmed = readFlag(body, 'partnershipConfirmed', reader.errors);
  reader.done();
  if (!isDecision(decision)) {
    const message = 'Choisissez « valider » ou « refuser ».';
    throw validationFailed([{ path: 'decision', rule: 'NOT_ALLOWED', message }]);
  }
  const status = DECISION_STATUSES[decision];
  if (status === 'approved') return { status, reason: null, partnershipConfirmed };
  assertValid(lengthErrors('reason', reason, REASON.min, REASON.max));
  return { status, reason, partnershipConfirmed };
}
