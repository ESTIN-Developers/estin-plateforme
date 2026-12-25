import { formatDateTime } from '../lib/format';
import type { Notification, NotificationType } from './types';

type Params = Record<string, string>;
type Name = (id: string) => string;

const DOCUMENTS: Record<string, string> = {
  authorization: 'autorisation de soutenance',
  thesis: 'mémoire final',
  plagiarism_report: 'rapport de plagiat',
};

const DEFENSE_ROLES: Record<string, string> = {
  student: 'étudiant',
  supervisor: 'encadrant',
  president: 'président du jury',
  member: 'membre du jury',
};

/** Refus posés par le système ; un motif écrit par une personne est affiché tel quel. */
const AUTOMATIC_REASONS: Record<string, string> = {
  student_assigned: 'Vous avez été affecté à un autre sujet.',
  subject_full: 'Le sujet a atteint sa capacité.',
};

const title = (p: Params) => `« ${p['title'] ?? ''} »`;
const person = (id: string | undefined, name: Name, unknown: string) => (id ? name(id) : unknown);
const when = (iso: string | undefined) =>
  iso && !Number.isNaN(Date.parse(iso)) ? formatDateTime(iso) : 'date inconnue';
const room = (id: string | undefined, name: Name) => (id ? name(id) : 'salle inconnue');
const slot = (p: Params, name: Name) => `${when(p['startsAt'])}, ${room(p['roomId'], name)}`;
const convocation = (p: Params) => {
  const role = DEFENSE_ROLES[p['role'] ?? ''];
  return role ? ` (${role})` : '';
};

const SENTENCES: Record<NotificationType, (p: Params, name: Name) => string> = {
  subject_approved: (p) => `Votre sujet ${title(p)} est validé et publié.`,
  subject_rejected: (p) => `Votre sujet ${title(p)} est refusé.`,
  subject_changes_requested: (p) => `La scolarité demande des modifications sur ${title(p)}.`,
  application_received: (p, name) =>
    `${person(p['studentId'], name, 'Un étudiant')} a postulé à ${title(p)}.`,
  application_accepted: (p) =>
    `Votre candidature à ${title(p)} est acceptée : vous êtes affecté à ce sujet.`,
  application_rejected: (p) => `Votre candidature à ${title(p)} n’est pas retenue.`,
  assignment_cancelled: (p) => `Votre affectation à ${title(p)} est annulée.`,
  assignment_changed: (p) =>
    `Votre affectation passe de « ${p['previousTitle'] ?? ''} » à ${title(p)}.`,
  document_uploaded: (p, name) =>
    `${person(p['uploadedBy'], name, 'Une personne')} a déposé la pièce « ${
      DOCUMENTS[p['document'] ?? ''] ?? 'document'
    } » pour ${title(p)}.`,
  documents_expected: (p) => {
    const documents = (p['documents'] ?? '')
      .split(',')
      .map((code) => DOCUMENTS[code.trim()])
      .filter(Boolean);
    return `Rappel de la scolarité pour ${title(p)}, à déposer : ${
      new Intl.ListFormat('fr').format(documents as string[]) || 'les pièces manquantes'
    }.`;
  },
  defense_scheduled: (p, name) =>
    `Convocation${convocation(p)} : soutenance de ${title(p)} le ${slot(p, name)}.`,
  defense_rescheduled: (p, name) =>
    `La soutenance de ${title(p)} est déplacée${convocation(p)} : le ${slot(p, name)}, au lieu du ${when(
      p['previousStartsAt'],
    )}, ${room(p['previousRoomId'], name)}.`,
  defense_unscheduled: (p, name) =>
    `Convocation annulée : la soutenance de ${title(p)} prévue le ${slot(p, name)}, n’a plus lieu.`,
  defense_report_uploaded: (p, name) =>
    `${person(p['uploadedBy'], name, 'Le président du jury')} a déposé le rapport de soutenance de ${title(p)}.`,
  internship_approved: (p) =>
    `Votre déclaration de stage chez ${p['organization'] ?? 'l’organisme'} est validée.`,
  internship_rejected: (p) =>
    `Votre déclaration de stage chez ${p['organization'] ?? 'l’organisme'} est refusée.`,
};

/** Identifiants du référentiel cités par un avis, à résoudre avant d'écrire sa phrase. */
export const namedIds = ({ params }: Notification) =>
  [params['studentId'], params['uploadedBy'], params['roomId'], params['previousRoomId']].filter(
    (id) => id !== undefined,
  );

export function describeNotification(
  { type, params }: Notification,
  name: Name,
): { text: string; reason: string | undefined } {
  // Un type ajouté par l'API avant cette page garde une phrase lisible.
  const sentence = Object.hasOwn(SENTENCES, type) ? SENTENCES[type] : undefined;
  const reason = params['autoReason'] ? AUTOMATIC_REASONS[params['autoReason']] : params['reason'];
  return {
    text: sentence ? sentence(params, name) : `Nouvel avis sur ${title(params)}.`,
    reason: reason ? `Motif : ${reason}` : undefined,
  };
}
