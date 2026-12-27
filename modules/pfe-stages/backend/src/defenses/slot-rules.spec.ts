import { HttpException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { parseInstant, readSlot, readSlotQuery } from './slot-rules.js';

const now = new Date('2026-12-06T10:00:00Z');
const slot = { roomId: 'sal-b101', startsAt: '2027-06-20T09:00:00+01:00' };

function errorsOf(read: () => unknown): [string, string][] {
  try {
    read();
  } catch (error) {
    const body = (error as HttpException).getResponse() as {
      detail: { fields: { path: string; rule: string }[] };
    };
    return body.detail.fields.map(({ path, rule }) => [path, rule]);
  }
  throw new Error('La demande a été acceptée.');
}

describe('nouvelle plage', () => {
  it.each([
    ['une heure et demie', '2027-06-20T10:30:00+01:00'],
    ['huit heures exactement', '2027-06-20T17:00:00+01:00'],
  ])('accepte %s', (_name, endsAt) => {
    expect(readSlot({ ...slot, endsAt }, now)).toEqual({
      roomId: slot.roomId,
      startsAt: new Date('2027-06-20T08:00:00Z'),
      endsAt: new Date(endsAt),
    });
  });

  const end = '2027-06-20T10:30:00+01:00';
  it.each<[string, object, [string, string][]]>([
    ['plus de huit heures', { endsAt: '2027-06-20T17:01:00+01:00' }, [['endsAt', 'MAXIMUM']]],
    ['fin égale au début', { endsAt: slot.startsAt }, [['endsAt', 'MINIMUM']]],
    ['fin avant le début', { endsAt: '2027-06-20T08:00:00+01:00' }, [['endsAt', 'MINIMUM']]],
    [
      'dans le passé',
      { startsAt: '2026-12-06T09:00:00Z', endsAt: '2026-12-06T11:00:00Z' },
      [['startsAt', 'IN_THE_PAST']],
    ],
    [
      'commençant à l’instant même',
      { startsAt: now.toISOString(), endsAt: '2026-12-06T11:00:00Z' },
      [['startsAt', 'IN_THE_PAST']],
    ],
    [
      'passée et à l’envers',
      { startsAt: '2026-12-06T09:00:00Z', endsAt: '2026-12-06T08:00:00Z' },
      [
        ['startsAt', 'IN_THE_PAST'],
        ['endsAt', 'MINIMUM'],
      ],
    ],
    [
      'sans dates',
      { startsAt: undefined },
      [
        ['startsAt', 'REQUIRED'],
        ['endsAt', 'REQUIRED'],
      ],
    ],
    ['sans salle', { roomId: '', endsAt: end }, [['roomId', 'REQUIRED']]],
    ['salle mal désignée', { roomId: 'B101', endsAt: end }, [['roomId', 'FORMAT']]],
    ['heure sans fuseau', { endsAt: '2027-06-20T10:30:00' }, [['endsAt', 'FORMAT']]],
    ['un 30 février', { endsAt: '2027-02-30T10:30:00Z' }, [['endsAt', 'FORMAT']]],
    ['champ inconnu', { endsAt: end, room: 'x' }, [['room', 'NOT_ALLOWED']]],
  ])('refuse : %s', (_name, change, errors) => {
    expect(errorsOf(() => readSlot({ ...slot, ...change }, now))).toEqual(errors);
  });
});

describe('instants', () => {
  it.each(['2027-06-20T09:00Z', '2027-06-20T09:00:00.250-05:30'])('lit %s', (text) => {
    expect(parseInstant(text)).toEqual(new Date(text));
  });

  it.each(['', '2027-06-20', 'demain', '2027-13-01T09:00:00Z', '2027-06-20T25:00:00Z'])(
    'refuse « %s »',
    (text) => {
      expect(parseInstant(text)).toBeNull();
    },
  );
});

describe('filtres des plages', () => {
  it('sans filtre, part de maintenant', () => {
    expect(readSlotQuery({}, now)).toEqual({ roomId: null, free: null, from: now });
  });

  it('lit la salle, la disponibilité et le début', () => {
    const query = { roomId: 'sal-b101', free: 'false', from: '2027-01-01T00:00:00Z' };
    expect(readSlotQuery(query, now)).toEqual({
      roomId: 'sal-b101',
      free: false,
      from: new Date(query.from),
    });
  });

  it('signale les filtres invalides', () => {
    expect(errorsOf(() => readSlotQuery({ free: 'peut-être', from: 'demain' }, now))).toEqual([
      ['query.free', 'NOT_ALLOWED'],
      ['query.from', 'FORMAT'],
    ]);
  });
});
