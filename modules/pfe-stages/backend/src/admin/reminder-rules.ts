import { BodyReader } from '../common/body.js';
import { assertValid, validationFailed } from '../common/errors.js';
import type { DocumentType } from '../documents/pfe-file.js';
import { isUuid } from './filters.js';

const MAX_FILES = 500;

export interface Recipient {
  recipientId: string;
  documents: DocumentType[];
}

/**
 * Qui un dossier attend, l'étudiant d'abord : il doit le mémoire et le rapport de plagiat,
 * l'encadrant l'autorisation de soutenance.
 */
export function recipientsOf(
  studentId: string,
  supervisorId: string,
  missing: readonly DocumentType[],
): Recipient[] {
  const fromStudent = missing.filter((type) => type !== 'authorization');
  const fromSupervisor = missing.filter((type) => type === 'authorization');
  return [
    { recipientId: studentId, documents: fromStudent },
    { recipientId: supervisorId, documents: fromSupervisor },
  ].filter((recipient) => recipient.documents.length > 0);
}

function fileIdsError(ids: string[]): [rule: string, message: string] | null {
  if (ids.length === 0) return ['REQUIRED', 'Choisissez au moins un dossier.'];
  if (ids.length > MAX_FILES) return ['MAX_ITEMS', `${MAX_FILES} dossiers au maximum.`];
  if (!ids.every(isUuid)) return ['FORMAT', 'Un identifiant de dossier est invalide.'];
  if (new Set(ids).size < ids.length) return ['UNIQUE', 'Un dossier est choisi deux fois.'];
  return null;
}

/** Les dossiers à relancer ; `null` (champ ou corps absent) : tous les dossiers incomplets. */
export function readFileIds(body: unknown): string[] | null {
  const reader = new BodyReader(body ?? {}, ['fileIds']);
  reader.done();
  const value = (body as { fileIds?: unknown } | undefined)?.fileIds;
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw validationFailed([
      { path: 'fileIds', rule: 'TYPE', message: 'Ce champ doit être une liste de textes.' },
    ]);
  }
  const ids = value.map((id: string) => id.toLowerCase());
  const error = fileIdsError(ids);
  assertValid(error ? [{ path: 'fileIds', rule: error[0], message: error[1] }] : []);
  return ids;
}
