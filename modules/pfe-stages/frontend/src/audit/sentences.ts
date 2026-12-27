import { DOCUMENTS } from '../files/labels';
import type { DocumentType } from '../files/types';
import { formatDateTime } from '../lib/format';
import type { AuditAction, AuditEntity, AuditEvent } from './types';

type Details = Record<string, string>;
type Name = (id: string) => string;

export const ENTITY_LABELS: Record<AuditEntity, string> = {
  subject: 'Sujet',
  assignment: 'Affectation',
  document: 'Pièce',
  defense: 'Soutenance',
  defense_report: 'Rapport de soutenance',
  internship: 'Déclaration de stage',
};

export const ACTION_LABELS: Record<AuditAction, string> = {
  subject_approved: 'Sujet validé',
  subject_rejected: 'Sujet refusé',
  subject_changes_requested: 'Modifications demandées sur un sujet',
  assignment_created: 'Affectation créée',
  assignment_cancelled: 'Affectation annulée',
  assignment_changed: 'Affectation changée',
  document_uploaded: 'Pièce déposée',
  defense_scheduled: 'Soutenance programmée',
  defense_rescheduled: 'Soutenance modifiée',
  defense_unscheduled: 'Soutenance déprogrammée',
  defense_held: 'Soutenance tenue',
  defense_report_uploaded: 'Rapport de soutenance déposé',
  defense_archived: 'Soutenance archivée',
  internship_approved: 'Déclaration de stage validée',
  internship_rejected: 'Déclaration de stage refusée',
};

/** « La scolarité » pour un compte de la scolarité autre que le sien, sans fiche au référentiel. */
export const actorName = (id: string, name: Name) => {
  const known = name(id);
  return known === 'Scolarité' ? 'La scolarité' : known;
};

const title = (d: Details) => `« ${d['title'] ?? ''} »`;
const student = (d: Details, name: Name) => (d['studentId'] ? name(d['studentId']) : 'un étudiant');
const version = (d: Details) => (d['version'] ? ` (version ${d['version']})` : '');
const piece = (d: Details) =>
  DOCUMENTS[d['document'] as DocumentType]?.title.toLowerCase() ?? 'document';
const internship = (d: Details, name: Name) =>
  `la déclaration de stage de ${student(d, name)} chez ${d['organization'] ?? 'l’organisme'}`;

/** Ce qui a été fait, à la suite du nom de la personne. */
const SENTENCES: Record<AuditAction, (d: Details, name: Name) => string> = {
  subject_approved: (d) => `a validé le sujet ${title(d)}`,
  subject_rejected: (d) => `a refusé le sujet ${title(d)}`,
  subject_changes_requested: (d) => `a demandé des modifications sur le sujet ${title(d)}`,
  assignment_created: (d, name) => `a affecté ${student(d, name)} au sujet ${title(d)}`,
  assignment_cancelled: (d, name) =>
    `a annulé l’affectation de ${student(d, name)} au sujet ${title(d)}`,
  assignment_changed: (d, name) =>
    `a déplacé ${student(d, name)} de « ${d['previousTitle'] ?? ''} » vers ${title(d)}`,
  document_uploaded: (d, name) =>
    `a déposé la pièce « ${piece(d)} » du dossier de ${student(d, name)}${version(d)}`,
  defense_scheduled: (d, name) => `a programmé la soutenance de ${student(d, name)}`,
  defense_rescheduled: (d, name) => `a modifié la soutenance de ${student(d, name)}`,
  defense_unscheduled: (d, name) => `a déprogrammé la soutenance de ${student(d, name)}`,
  defense_held: (d, name) => `a marqué comme tenue la soutenance de ${student(d, name)}`,
  defense_report_uploaded: (d, name) =>
    `a déposé le rapport de soutenance de ${student(d, name)}${version(d)}`,
  defense_archived: (d, name) => `a archivé la soutenance de ${student(d, name)}`,
  internship_approved: (d, name) => `a validé ${internship(d, name)}`,
  internship_rejected: (d, name) => `a refusé ${internship(d, name)}`,
};

/** Le jury est écrit par l'API : président, examinateur, puis encadrant. */
const juryIds = (d: Details) => d['jury']?.split(',') ?? [];

function juryText(ids: string[], name: Name) {
  const roles = [' (président)', '', ' (encadrant)'];
  return ids.map((id, index) => `${name(id)}${roles[index] ?? ''}`).join(', ');
}

function specifics({ entityType, details: d }: AuditEvent, name: Name) {
  const jury = juryIds(d);
  return [
    (entityType === 'defense' || entityType === 'document' || entityType === 'defense_report') &&
      `Sujet : ${title(d)}`,
    d['startsAt'] && `Le ${formatDateTime(d['startsAt'])}`,
    d['roomId'] && `Salle : ${name(d['roomId'])}`,
    jury.length > 0 && `Jury : ${juryText(jury, name)}`,
    d['fileName'] && `Fichier : ${d['fileName']}`,
    d['sha256'] && `Empreinte : ${d['sha256'].slice(0, 12)}`,
    d['partnershipConfirmed'] && 'Accord de partenariat confirmé',
    d['reason'] && `Motif : ${d['reason']}`,
  ].filter((line): line is string => !!line);
}

/** Page de l'élément concerné, quand il en a encore une. */
function pathOf({ action, entityType, entityId, details }: AuditEvent) {
  switch (entityType) {
    case 'subject':
      return `/sujets/${entityId}`;
    case 'assignment':
      return '/affectations';
    case 'document':
      return details['fileId'] && `/dossiers/${details['fileId']}`;
    case 'defense':
      // Une soutenance déprogrammée n'existe plus.
      return action === 'defense_unscheduled' ? undefined : `/soutenances/${entityId}`;
    case 'defense_report':
      return details['defenseId'] && `/soutenances/${details['defenseId']}`;
    case 'internship':
      return `/stages/${entityId}`;
  }
}

/** Personnes et salles citées par une entrée, à nommer. */
export const namedIds = ({ actorId, details }: AuditEvent) => [
  actorId,
  details['studentId'],
  details['roomId'],
  ...juryIds(details),
];

export function describeEvent(event: AuditEvent, name: Name) {
  // Une action ajoutée par l'API avant cette page garde une phrase lisible.
  const done = Object.hasOwn(SENTENCES, event.action)
    ? SENTENCES[event.action](event.details, name)
    : 'a fait une action';
  return {
    text: `${actorName(event.actorId, name)} ${done}.`,
    lines: specifics(event, name),
    path: pathOf(event),
  };
}
