import { describe, expect, it } from 'vitest';
import { ACTION_LABELS, describeEvent } from './sentences';
import type { AuditAction, AuditEvent } from './types';

const NAMES: Record<string, string> = {
  'ens-0010': 'Meriem Lounis',
  'ens-0009': 'Idir Saidi',
  'ens-0011': 'Lina Ferhat',
  'etu-0083': 'Karim Ouali',
  'sal-b101': 'B101',
};
const name = (id: string) => NAMES[id] ?? id;

const event = (changes: Partial<AuditEvent>): AuditEvent => ({
  id: 'e1',
  actorId: 'ens-0010',
  action: 'document_uploaded',
  entityType: 'document',
  entityId: 'v1',
  details: {},
  createdAt: '2027-03-01T08:00:00.000Z',
  ...changes,
});

describe('phrases du journal', () => {
  it.each(Object.keys(ACTION_LABELS) as AuditAction[])(
    'écrit « %s » sans détail manquant visible',
    (action) => {
      expect(describeEvent(event({ action }), name).text).not.toContain('undefined');
    },
  );

  it('nomme la pièce et son dépôt, et mène au dossier', () => {
    const details = {
      fileId: 'f1',
      document: 'thesis',
      version: '2',
      fileName: 'memoire.pdf',
      sha256: 'abcdef0123456789',
      studentId: 'etu-0083',
      title: 'Vision',
    };
    expect(describeEvent(event({ details }), name)).toEqual({
      text: 'Meriem Lounis a déposé la pièce « mémoire final » du dossier de Karim Ouali (version 2).',
      lines: ['Sujet : « Vision »', 'Fichier : memoire.pdf', 'Empreinte : abcdef012345'],
      path: '/dossiers/f1',
    });
  });

  it('donne la date, la salle et le jury d’une soutenance', () => {
    const details = {
      studentId: 'etu-0083',
      title: 'Vision',
      startsAt: '2027-06-20T08:00:00.000Z',
      roomId: 'sal-b101',
      jury: 'ens-0009,ens-0011,ens-0010',
    };
    const described = describeEvent(
      event({ action: 'defense_scheduled', entityType: 'defense', entityId: 'd1', details }),
      name,
    );
    expect(described.lines).toEqual([
      'Sujet : « Vision »',
      'Le 20/06/2027 à 09:00',
      'Salle : B101',
      'Jury : Idir Saidi (président), Lina Ferhat, Meriem Lounis (encadrant)',
    ]);
    expect(described.path).toBe('/soutenances/d1');
  });

  it.each([
    ['defense_report', { defenseId: 'd1' }, '/soutenances/d1'],
    ['internship', {}, '/stages/v1'],
    ['assignment', {}, '/affectations'],
  ] as const)('mène de « %s » à sa page', (entityType, details, path) => {
    expect(describeEvent(event({ entityType, details }), name).path).toBe(path);
  });
});
