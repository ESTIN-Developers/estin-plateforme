import type { PipeTransform } from '@nestjs/common';
import type { Readable } from 'node:stream';
import { ApiException } from '@estin/shell-nest';
import { PFE_ERRORS } from '../common/pfe-errors.js';
import { IdParamPipe, rules, validateBody, type BodyRules } from '../common/validation.js';
import type { DecisionJury, RoleJury, TypeDocument } from '../generated/prisma/client.js';
import type { Pagination, PersonView, SubjectSummaryView } from '../subjects/subjects.dto.js';

/**
 * Paramètres, corps et réponses des routes des dossiers et des pièces (contrat : tag `projects`,
 * schémas Project, ProjectSummary, Document, DocumentType, Defense). Règles reprises de
 * code:apps/api/src/modules/dossier/dto/dossier.dto.ts (DossiersQueryDto, DepotDto),
 * dossier.controller.ts (TypePiece, TAILLE_ENVOI_MAX) et dossier.vue.ts (libellés, soutenance).
 */

// ------------------------------------------------------------------ Pièces

export const DOCUMENT_TYPES = [
  'authorization',
  'thesis',
  'plagiarism-report',
  'defense-report',
] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

/** Pièces déposées depuis le dossier ; le rapport de soutenance se dépose depuis la soutenance. */
export const UPLOADABLE_TYPES = ['authorization', 'thesis', 'plagiarism-report'] as const;
export type UploadableType = (typeof UPLOADABLE_TYPES)[number];

/** Type en base → type du contrat. */
export const DOCUMENT_TYPE: Record<TypeDocument, DocumentType> = {
  AUTORISATION: 'authorization',
  MEMOIRE: 'thesis',
  PLAGIAT: 'plagiarism-report',
  RAPPORT_SOUTENANCE: 'defense-report',
};

/** Type du contrat → type en base. */
export const TYPE_COLUMN: Record<DocumentType, TypeDocument> = {
  authorization: 'AUTORISATION',
  thesis: 'MEMOIRE',
  'plagiarism-report': 'PLAGIAT',
  'defense-report': 'RAPPORT_SOUTENANCE',
};

/** Pièces obligatoires d'un dossier complet, dans l'ordre du dépôt. */
export const REQUIRED_DOCUMENTS: TypeDocument[] = ['AUTORISATION', 'MEMOIRE', 'PLAGIAT'];

/** Ordre d'affichage des pièces d'un dossier. */
export const DOCUMENT_ORDER: Record<TypeDocument, number> = {
  AUTORISATION: 0,
  MEMOIRE: 1,
  PLAGIAT: 2,
  RAPPORT_SOUTENANCE: 3,
};

export const DOCUMENT_LABELS: Record<TypeDocument, string> = {
  AUTORISATION: 'Autorisation de soutenance',
  MEMOIRE: 'Mémoire final',
  PLAGIAT: 'Rapport de plagiat',
  RAPPORT_SOUTENANCE: 'Rapport de soutenance',
};

/** Nom d'une pièce au milieu d'une phrase. */
export const DOCUMENT_IN_SENTENCE: Record<TypeDocument, string> = {
  AUTORISATION: 'autorisation de soutenance',
  MEMOIRE: 'mémoire final',
  PLAGIAT: 'rapport de plagiat',
  RAPPORT_SOUTENANCE: 'rapport de soutenance',
};

/** Action du journal pour un dépôt : [premier dépôt, remplacement]. */
export const UPLOAD_ACTIONS: Record<TypeDocument, [string, string]> = {
  AUTORISATION: ['Autorisation de soutenance déposée', 'Autorisation de soutenance remplacée'],
  MEMOIRE: ['Mémoire déposé', 'Mémoire remplacé'],
  PLAGIAT: ['Rapport de plagiat déposé', 'Rapport de plagiat remplacé'],
  RAPPORT_SOUTENANCE: ['Rapport de soutenance déposé', 'Rapport de soutenance remplacé'],
};

const FILE_NAME_PARTS: Record<TypeDocument, string> = {
  AUTORISATION: 'autorisation',
  MEMOIRE: 'memoire',
  PLAGIAT: 'rapport-plagiat',
  RAPPORT_SOUTENANCE: 'rapport-soutenance',
};

/**
 * Nom de fichier d'une pièce, généré : `<cote>_<pièce>_v<version>.pdf`. Le nom du fichier envoyé n'est
 * ni conservé ni repris dans les messages : il peut contenir un nom de personne (loi 18-07).
 */
export const documentFileName = (ref: string, type: TypeDocument, version: number): string =>
  `${ref}_${FILE_NAME_PARTS[type]}_v${version}.pdf`;

// ------------------------------------------------------------------ Réponses

export interface DocumentView {
  id: number;
  type: DocumentType;
  version: number;
  fileName: string;
  size: number;
  uploadedAt: string;
  uploadedBy: PersonView;
}

export type JuryRole = 'president' | 'examiner' | 'supervisor';
export type JuryDecision = 'passed' | 'passed-with-corrections' | 'deferred';
export type DefenseStatus = 'scheduled' | 'report-filed' | 'archived';

export const JURY_ROLES: Record<RoleJury, JuryRole> = {
  PRESIDENT: 'president',
  EXAMINATEUR: 'examiner',
  ENCADRANT: 'supervisor',
};

/** Ordre du jury à l'affichage (ancien ORDRE_JURY). */
export const JURY_ORDER: Record<RoleJury, number> = { PRESIDENT: 0, EXAMINATEUR: 1, ENCADRANT: 2 };

export const JURY_DECISIONS: Record<DecisionJury, JuryDecision> = {
  ADMIS: 'passed',
  ADMIS_AVEC_CORRECTIONS: 'passed-with-corrections',
  AJOURNE: 'deferred',
};

export type JuryMemberView = PersonView & { role: JuryRole };

/** Soutenance au format du contrat (schéma Defense), telle que le dossier la montre. */
export interface DefenseView {
  ref: string;
  status: DefenseStatus;
  projectId: number;
  start: string;
  end: string;
  room: { id: string; label: string | null };
  jury: JuryMemberView[];
  /** Rôle de l'enseignant connecté dans le jury, s'il y siège. */
  myRole: JuryRole | null;
  decision: JuryDecision | null;
  grade: number | null;
  remarks: string | null;
}

export interface ProjectSummaryView {
  /** Identifiant du dossier = identifiant de l'affectation. */
  id: number;
  student: PersonView;
  subject: SubjectSummaryView;
  supervisor: PersonView;
  /** Les trois pièces obligatoires sont déposées. */
  complete: boolean;
  missingDocuments: DocumentType[];
  defenseRef: string | null;
}

export interface ProjectView extends ProjectSummaryView {
  /** Toutes les versions de toutes les pièces : par pièce, la plus récente d'abord. */
  documents: DocumentView[];
  defense: DefenseView | null;
}

export interface ProjectPage {
  data: ProjectSummaryView[];
  pagination: Pagination;
}

/** Fichier d'une pièce à télécharger. */
export interface DownloadFile {
  fileName: string;
  size: number;
  stream: Readable;
}

// ------------------------------------------------------------------ Paramètres

export const PROJECT_FILTERS = ['all', 'complete', 'incomplete', 'scheduled'] as const;
export type ProjectFilter = (typeof PROJECT_FILTERS)[number];

export interface ProjectQuery {
  filter: ProjectFilter;
  /** Nom ou prénom (sans accents ni majuscules), début du matricule ou de l'identifiant, cote. */
  q?: string;
  page: number;
  pageSize: number;
}

export const PROJECT_QUERY_RULES = {
  filter: rules.optional(
    rules.oneOf(PROJECT_FILTERS, 'Filtre possible : all, complete, incomplete, scheduled.'),
    'all',
  ),
  q: rules.optional(rules.string({ max: 100 }, 'La recherche fait 100 caractères au maximum.')),
  page: rules.optional(rules.integer({ min: 1, max: 100_000 }, 'La page va de 1 à 100 000.'), 1),
  pageSize: rules.optional(
    rules.integer({ min: 1, max: 100 }, 'Le nombre de dossiers par page va de 1 à 100.'),
    25,
  ),
} satisfies BodyRules<ProjectQuery>;

/** Identifiant d'un dossier dans un chemin (`ProjectId` du contrat : entier ≥ 1). */
export const projectIdPipe = () =>
  new IdParamPipe('projectId', "L'identifiant du dossier est un entier positif.");

/** Identifiant d'une pièce dans un chemin (`DocumentId` du contrat : entier ≥ 1). */
export const documentIdPipe = () =>
  new IdParamPipe('documentId', "L'identifiant de la pièce est un entier positif.");

// ------------------------------------------------------------------ Dépôt (multipart)

/**
 * Plafond technique de l'envoi (ancien TAILLE_ENVOI_MAX) : la plus grande limite qu'une campagne peut
 * fixer (50 Mo), plus une marge. Au-delà, multer arrête la lecture : 413 PAYLOAD_TOO_LARGE. La limite
 * de la campagne est vérifiée ensuite, par le service (413 aussi).
 */
export const UPLOAD_MAX_BYTES = 52 * 1024 * 1024;

/**
 * Options de multer (FileInterceptor de @nestjs/platform-express, stockage en mémoire) : un seul
 * fichier, dans le champ `file` ; quelques champs texte courts (`type`, `attestation`).
 */
export const UPLOAD_OPTIONS = {
  limits: { fileSize: UPLOAD_MAX_BYTES, files: 1, fields: 5, fieldSize: 1024, parts: 6 },
};

/** Fichier reçu par multer (stockage en mémoire), réduit à ce que le module lit. */
export interface UploadedPdf {
  buffer: Buffer;
}

export interface UploadInput {
  type: UploadableType;
  /** Autorisation : l'encadrant atteste que le travail est prêt (false si absent). */
  attestation: boolean;
}

const UPLOAD_RULES = {
  type: rules.string({ min: 1, max: 40 }, 'Choisissez le type de pièce à déposer.'),
  attestation: rules.optional(rules.flag("L'attestation vaut true (cochée) ou false.")),
} satisfies BodyRules<{ type: string; attestation?: boolean }>;

/** 422 PFE_DOCUMENT_TYPE_INVALID, sur le champ `type`. */
export function documentTypeInvalid(message: string): ApiException {
  return new ApiException(422, PFE_ERRORS.DOCUMENT_TYPE_INVALID, message, {
    fields: [{ path: 'type', rule: 'NOT_ALLOWED', message }],
  });
}

const isUploadable = (type: string): type is UploadableType =>
  (UPLOADABLE_TYPES as readonly string[]).includes(type);

/**
 * Champs texte du dépôt : 422 VALIDATION_FAILED (type absent, attestation illisible, champ inconnu),
 * puis 422 PFE_DOCUMENT_TYPE_INVALID pour un type inconnu ou qui ne se dépose pas ici.
 */
export class UploadBodyPipe implements PipeTransform<unknown, UploadInput> {
  transform(value: unknown): UploadInput {
    const input = validateBody(UPLOAD_RULES, value);
    if (input.type === 'defense-report') {
      throw documentTypeInvalid(
        'Le rapport de soutenance se dépose depuis la soutenance, par le président du jury.',
      );
    }
    if (!isUploadable(input.type)) {
      throw documentTypeInvalid(
        "Ce type de pièce n'existe pas : choisissez authorization, thesis ou plagiarism-report.",
      );
    }
    return { type: input.type, attestation: input.attestation ?? false };
  }
}
