import { describe, expect, it } from 'vitest';
import {
  rescheduledConvocations,
  scheduledConvocations,
  unscheduledConvocations,
  type Planned,
} from './convocations.js';
import type { Examiner } from './defense-rules.js';

const morning = {
  roomId: 'sal-amphi-a',
  startsAt: new Date('2027-06-20T08:00:00Z'),
  endsAt: new Date('2027-06-20T09:30:00Z'),
};
const afternoon = {
  roomId: 'sal-b101',
  startsAt: new Date('2027-06-20T13:00:00Z'),
  endsAt: new Date('2027-06-20T14:00:00Z'),
};

const jury = (president: string, member: string): Examiner[] => [
  { teacherId: president, role: 'president' },
  { teacherId: member, role: 'member' },
];

const planned = (slot = morning, examiners = jury('px', 'mx')): Planned => ({
  slot,
  facts: {
    id: 'def-1',
    assignmentId: 'asg-1',
    studentId: 'sx',
    supervisorId: 'ex',
    subjectId: 'sub-1',
    title: 'Sujet X',
    examiners,
  },
});

const common = { subjectId: 'sub-1', title: 'Sujet X', defenseId: 'def-1' };
const slotParams = (slot: typeof morning) => ({
  startsAt: slot.startsAt.toISOString(),
  endsAt: slot.endsAt.toISOString(),
  roomId: slot.roomId,
});
const summary = (notifications: ReturnType<typeof scheduledConvocations>) =>
  notifications.map((n) => `${n.recipientId} ${n.type} ${n.params['role']}`);

describe('convocations', () => {
  it('convoque l’étudiant, l’encadrant et les examinateurs, chacun une fois', () => {
    const sent = scheduledConvocations(planned());
    expect(summary(sent)).toEqual([
      'sx defense_scheduled student',
      'ex defense_scheduled supervisor',
      'px defense_scheduled president',
      'mx defense_scheduled member',
    ]);
    expect(sent[0]).toEqual({
      recipientId: 'sx',
      type: 'defense_scheduled',
      params: { ...common, ...slotParams(morning), role: 'student' },
      link: '/soutenances/def-1',
    });
  });

  it('libère tout le monde à l’annulation, avec la plage annulée et un renvoi vers la liste', () => {
    const sent = unscheduledConvocations(planned());
    expect(sent).toHaveLength(4);
    for (const notification of sent) {
      expect(notification).toMatchObject({
        type: 'defense_unscheduled',
        params: slotParams(morning),
        link: '/soutenances',
      });
    }
  });

  it('une plage déplacée prévient tout le monde, avec l’ancienne', () => {
    const sent = rescheduledConvocations(planned(), planned(afternoon));
    expect(sent.map((n) => n.type)).toEqual(Array(4).fill('defense_rescheduled'));
    expect(sent[0]?.params).toEqual({
      ...common,
      ...slotParams(afternoon),
      role: 'student',
      previousStartsAt: morning.startsAt.toISOString(),
      previousRoomId: morning.roomId,
    });
  });

  it.each<[string, Examiner[], string[]]>([
    [
      'un autre membre',
      jury('px', 'n1'),
      [
        'px defense_rescheduled president',
        'n1 defense_scheduled member',
        'mx defense_unscheduled member',
      ],
    ],
    [
      'un autre président',
      jury('n1', 'mx'),
      [
        'n1 defense_scheduled president',
        'mx defense_rescheduled member',
        'px defense_unscheduled president',
      ],
    ],
    [
      'rôles échangés : les deux restent, avec leur nouveau rôle',
      jury('mx', 'px'),
      ['mx defense_rescheduled president', 'px defense_rescheduled member'],
    ],
    [
      'jury entièrement remplacé',
      jury('n1', 'n2'),
      [
        'n1 defense_scheduled president',
        'n2 defense_scheduled member',
        'px defense_unscheduled president',
        'mx defense_unscheduled member',
      ],
    ],
  ])('nouveau jury : %s', (_name, examiners, expected) => {
    const sent = rescheduledConvocations(planned(), planned(morning, examiners));
    expect(summary(sent)).toEqual([
      'sx defense_rescheduled student',
      'ex defense_rescheduled supervisor',
      ...expected,
    ]);
  });

  it('un examinateur libéré reçoit la plage à laquelle il était convoqué', () => {
    const sent = rescheduledConvocations(planned(), planned(afternoon, jury('px', 'n1')));
    expect(sent.find((n) => n.recipientId === 'mx')?.params).toEqual({
      ...common,
      ...slotParams(morning),
      role: 'member',
    });
  });
});
