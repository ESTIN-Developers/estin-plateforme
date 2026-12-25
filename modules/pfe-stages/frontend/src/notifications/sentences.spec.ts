// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { describeNotification, namedIds } from './sentences';
import type { Notification, NotificationType } from './types';

const NAMES: Record<string, string> = {
  'etu-0083': 'Karim Ouali',
  'ens-0009': 'Pr Idir Saidi',
  'sal-a': 'Amphithéâtre A',
  'sal-b': 'Salle de soutenance',
};
const name = (id: string) => NAMES[id] ?? id;

const notification = (type: NotificationType, params: Record<string, string>): Notification => ({
  id: 'n1',
  type,
  params: { subjectId: 's1', title: 'Chatbot', ...params },
  link: '/sujets/s1',
  read: false,
  createdAt: '2026-12-01T09:00:00.000Z',
});

const slot = {
  startsAt: '2027-06-20T08:00:00.000Z',
  endsAt: '2027-06-20T09:30:00.000Z',
  roomId: 'sal-a',
};
const internship = { internshipId: 'i1', organization: 'Sonatrach' };

const SENTENCES: [NotificationType, Record<string, string>, string][] = [
  ['subject_approved', {}, 'Votre sujet « Chatbot » est validé et publié.'],
  ['subject_rejected', {}, 'Votre sujet « Chatbot » est refusé.'],
  ['subject_changes_requested', {}, 'La scolarité demande des modifications sur « Chatbot ».'],
  ['application_received', { studentId: 'etu-0083' }, 'Karim Ouali a postulé à « Chatbot ».'],
  [
    'application_accepted',
    {},
    'Votre candidature à « Chatbot » est acceptée : vous êtes affecté à ce sujet.',
  ],
  ['application_rejected', {}, 'Votre candidature à « Chatbot » n’est pas retenue.'],
  ['assignment_cancelled', {}, 'Votre affectation à « Chatbot » est annulée.'],
  [
    'assignment_changed',
    { previousTitle: 'Ancien' },
    'Votre affectation passe de « Ancien » à « Chatbot ».',
  ],
  [
    'document_uploaded',
    { document: 'thesis', uploadedBy: 'etu-0083' },
    'Karim Ouali a déposé la pièce « mémoire final » pour « Chatbot ».',
  ],
  [
    'documents_expected',
    { documents: 'thesis,plagiarism_report,inconnue' },
    'Rappel de la scolarité pour « Chatbot », à déposer : mémoire final et rapport de plagiat.',
  ],
  [
    'defense_scheduled',
    { ...slot, role: 'president' },
    'Convocation (président du jury) : soutenance de « Chatbot » le 20/06/2027 à 09:00, Amphithéâtre A.',
  ],
  [
    'defense_rescheduled',
    {
      ...slot,
      role: 'student',
      roomId: 'sal-b',
      startsAt: '2027-06-21T13:00:00.000Z',
      previousStartsAt: slot.startsAt,
      previousRoomId: 'sal-a',
    },
    'La soutenance de « Chatbot » est déplacée (étudiant) : le 21/06/2027 à 14:00, Salle de soutenance, au lieu du 20/06/2027 à 09:00, Amphithéâtre A.',
  ],
  [
    'defense_unscheduled',
    slot,
    'Convocation annulée : la soutenance de « Chatbot » prévue le 20/06/2027 à 09:00, Amphithéâtre A, n’a plus lieu.',
  ],
  [
    'defense_report_uploaded',
    { uploadedBy: 'ens-0009' },
    'Pr Idir Saidi a déposé le rapport de soutenance de « Chatbot ».',
  ],
  ['internship_approved', internship, 'Votre déclaration de stage chez Sonatrach est validée.'],
  ['internship_rejected', internship, 'Votre déclaration de stage chez Sonatrach est refusée.'],
];

describe('phrases des avis', () => {
  it.each(SENTENCES)('écrit « %s »', (type, params, sentence) => {
    expect(describeNotification(notification(type, params), name).text).toBe(sentence);
  });

  it('couvre chaque type émis par l’API', () => {
    const source = readFileSync(
      new URL('../../../backend/src/notifications/notifications.service.ts', import.meta.url),
      'utf8',
    );
    const [, list = ''] = /NOTIFICATION_TYPES = \[([\s\S]*?)\] as const/.exec(source) ?? [];
    const emitted = [...list.matchAll(/'([a-z_]+)'/g)].map((match) => match[1]);
    expect(emitted.length).toBeGreaterThan(0);
    expect(SENTENCES.map(([type]) => type).sort()).toEqual(emitted.sort());
  });

  it('traduit un motif automatique et garde tel quel le motif d’une personne', () => {
    const reason = (params: Record<string, string>) =>
      describeNotification(notification('application_rejected', params), name).reason;
    expect(reason({ autoReason: 'subject_full' })).toBe('Motif : Le sujet a atteint sa capacité.');
    expect(reason({ autoReason: 'student_assigned' })).toBe(
      'Motif : Vous avez été affecté à un autre sujet.',
    );
    expect(reason({ reason: 'Profil éloigné.' })).toBe('Motif : Profil éloigné.');
    expect(reason({})).toBeUndefined();
  });

  it('reste lisible avec une date ou un paramètre manquant, ou un type inconnu', () => {
    const text = (type: string, params: Record<string, string> = {}) =>
      describeNotification(notification(type as NotificationType, params), name).text;
    expect(text('defense_scheduled', { startsAt: 'hier' })).toBe(
      'Convocation : soutenance de « Chatbot » le date inconnue, salle inconnue.',
    );
    expect(text('toString')).toBe('Nouvel avis sur « Chatbot ».');
  });

  it('cite les identifiants à résoudre', () => {
    const changed = notification('defense_rescheduled', {
      roomId: 'sal-b',
      previousRoomId: 'sal-a',
    });
    expect(namedIds(changed)).toEqual(['sal-b', 'sal-a']);
  });
});
