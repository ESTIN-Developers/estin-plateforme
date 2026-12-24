import type { PfeDb } from '../activity-log/activity-log.service.js';

/** Espace de verrous consultatifs des étudiants (ancien `VERROU_ETUDIANT`). Les sujets : 1002 (quota). */
const STUDENT_LOCK = 1001;

/**
 * Verrou consultatif du planning des soutenances (ancien `VERROU_PLANNING`, même valeur) : un seul
 * espace, clé `(2002, 0)`, distinct des verrous `(1001, …)` des étudiants et `(1002, …)` des
 * propositions de sujets.
 */
const PLANNING_LOCK = 2002;

/**
 * Verrou consultatif d'un étudiant (`etu-…`) jusqu'à la fin de la transaction `tx` : sérialise ses
 * candidatures (limite des candidatures en attente) et son affectation (une seule).
 *
 * Ordre des verrous dans une transaction (R32), toujours le même pour éviter les interblocages
 * (PostgreSQL 40P01) : la ligne du sujet d'abord (`SubjectsService.lockForUpdate`, `loadForUpdate` ou
 * `applicationBlockers` dans une transaction), puis l'étudiant, puis la ligne de l'affectation,
 * puis le planning (lockPlanning).
 */
export async function lockStudent(tx: PfeDb, studentId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${STUDENT_LOCK}::int, hashtext(${studentId}::text))`;
}

/**
 * Verrou du planning des soutenances jusqu'à la fin de la transaction `tx` : une seule programmation
 * (ou un seul déplacement) à la fois, si bien que la vérification des conflits de salle et de jury,
 * refaite sous ce verrou, reste exacte jusqu'à l'écriture (ancien `VERROU_PLANNING`). L'ouverture
 * et la suppression d'une plage le prennent aussi (seul verrou de leur transaction) : une soutenance
 * n'arrive jamais dans une plage supprimée, deux plages ouvertes ensemble ne se chevauchent pas.
 *
 * Ordre global des verrous (R36) : ligne du sujet → étudiant → ligne de l'affectation → planning.
 * Une programmation prend la ligne de l'affectation (dossier) PUIS ce verrou, en dernier.
 */
export async function lockPlanning(tx: PfeDb): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${PLANNING_LOCK}::int, 0)`;
}
