import type { Prisma } from '../generated/prisma/client.js';

/**
 * Identifiants générés par le noyau (ADR-0004 et ADR-0008).
 *
 * Les personnes reçoivent un numéro attribué par une **séquence PostgreSQL** : deux créations
 * concurrentes ne peuvent pas obtenir le même numéro, et un numéro n'est jamais réattribué. Les
 * salles dérivent leur identifiant de leur code unique à la création ; l'identifiant reste stable
 * même si le code change ensuite.
 */

const MAX_SEQUENCE_VALUE = 9999;

async function nextId(
  tx: Prisma.TransactionClient,
  sequence: string,
  prefix: string,
): Promise<string> {
  const rows = await tx.$queryRaw<Array<{ value: bigint }>>`
    SELECT nextval(${sequence}::regclass) AS value
  `;
  const value = rows[0]?.value;
  if (value === undefined) {
    throw new Error(`La séquence ${sequence} n'a renvoyé aucune valeur.`);
  }
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > MAX_SEQUENCE_VALUE) {
    throw new Error(`Espace d'identifiants épuisé pour ${prefix} (valeur ${String(value)}).`);
  }
  return `${prefix}-${String(number).padStart(4, '0')}`;
}

/** `etu-0107`, `etu-0108`… (séquence `core_data.student_id_seq`). */
export function nextStudentId(tx: Prisma.TransactionClient): Promise<string> {
  return nextId(tx, 'core_data.student_id_seq', 'etu');
}

/** `ens-0025`, `ens-0026`… (séquence `core_data.teacher_id_seq`). */
export function nextTeacherId(tx: Prisma.TransactionClient): Promise<string> {
  return nextId(tx, 'core_data.teacher_id_seq', 'ens');
}

/** `imp-0001`, `imp-0002`… (séquence `core_data.import_job_id_seq`). */
export function nextImportJobId(tx: Prisma.TransactionClient): Promise<string> {
  return nextId(tx, 'core_data.import_job_id_seq', 'imp');
}

/** `not-0001`, `not-0002`… (séquence `core_data.notification_id_seq`). */
export function nextNotificationId(tx: Prisma.TransactionClient): Promise<string> {
  return nextId(tx, 'core_data.notification_id_seq', 'not');
}

/** `fil-0001`, `fil-0002`… (séquence `core_data.file_id_seq`). */
export function nextFileId(tx: Prisma.TransactionClient): Promise<string> {
  return nextId(tx, 'core_data.file_id_seq', 'fil');
}

/** `eml-0001`, `eml-0002`… (séquence `core_data.email_outbox_id_seq`). */
export function nextEmailOutboxId(tx: Prisma.TransactionClient): Promise<string> {
  return nextId(tx, 'core_data.email_outbox_id_seq', 'eml');
}

/** `sal-c101` pour le code `C101` : identifiant stable, dérivé du code à la création. */
export function roomIdFromCode(code: string): string {
  const slug = code
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
  if (slug.length < 2 || slug.length > 20) {
    throw new Error(`Code de salle incompatible avec un identifiant : ${code}`);
  }
  return `sal-${slug}`;
}
