import type { FieldError } from '@estin/shell-errors';
import { BodyReader } from '../common/body.js';
import { validationFailed } from '../common/errors.js';

export const UNKNOWN_SLOT = "Cette plage n'existe pas.";

const MAX_SLOT_HOURS = 8;
const MAX_SLOT_MS = MAX_SLOT_HOURS * 60 * 60 * 1000;
const ROOM_ID = /^sal-[a-z0-9-]{2,20}$/;
/** ISO 8601 avec fuseau : sans lui, l'heure dépendrait du réglage du serveur. */
const INSTANT =
  /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)$/;

export interface TimeRange {
  startsAt: Date;
  endsAt: Date;
}

export interface SlotContent extends TimeRange {
  roomId: string;
}

export interface SlotView {
  id: string;
  roomId: string;
  startsAt: string;
  endsAt: string;
  defenseId: string | null;
}

export const toSlotView = (
  slot: SlotContent & { id: string },
  defenseId: string | null,
): SlotView => ({
  id: slot.id,
  roomId: slot.roomId,
  startsAt: slot.startsAt.toISOString(),
  endsAt: slot.endsAt.toISOString(),
  defenseId,
});

export function parseInstant(text: string): Date | null {
  const day = INSTANT.exec(text)?.[1];
  if (!day) return null;
  // `Date` accepte un 30 février en le reportant sur mars.
  const midnight = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(midnight.getTime()) || !midnight.toISOString().startsWith(day)) return null;
  return new Date(text);
}

const invalidInstant = (path: string): FieldError => ({
  path,
  rule: 'FORMAT',
  message: 'Indiquez une date et une heure avec leur fuseau (ISO 8601).',
});

function readInstant(reader: BodyReader, path: string): Date | null {
  const text = reader.text(path);
  const instant = parseInstant(text);
  if (text === '') {
    reader.errors.push({ path, rule: 'REQUIRED', message: 'Indiquez la date et l’heure.' });
  } else if (!instant) {
    reader.errors.push(invalidInstant(path));
  }
  return instant;
}

/** Une nouvelle plage commence dans le futur et dure au plus huit heures. */
export function readSlot(body: unknown, now: Date): SlotContent {
  const reader = new BodyReader(body, ['roomId', 'startsAt', 'endsAt']);
  const roomId = reader.text('roomId');
  if (!ROOM_ID.test(roomId)) {
    reader.errors.push({
      path: 'roomId',
      rule: roomId === '' ? 'REQUIRED' : 'FORMAT',
      message: 'Choisissez une salle.',
    });
  }
  const startsAt = readInstant(reader, 'startsAt');
  const endsAt = readInstant(reader, 'endsAt');
  if (startsAt && startsAt <= now) {
    reader.errors.push({
      path: 'startsAt',
      rule: 'IN_THE_PAST',
      message: 'La plage doit commencer dans le futur.',
    });
  }
  if (startsAt && endsAt && endsAt <= startsAt) {
    reader.errors.push({
      path: 'endsAt',
      rule: 'MINIMUM',
      message: 'La fin doit suivre le début.',
    });
  } else if (startsAt && endsAt && endsAt.getTime() - startsAt.getTime() > MAX_SLOT_MS) {
    reader.errors.push({
      path: 'endsAt',
      rule: 'MAXIMUM',
      message: `Une plage dure au plus ${MAX_SLOT_HOURS} heures.`,
    });
  }
  if (!startsAt || !endsAt || reader.errors.length > 0) throw validationFailed(reader.errors);
  return { roomId, startsAt, endsAt };
}

/** Filtres de la liste ; sans `from`, les plages pas encore terminées. */
export function readSlotQuery(query: Record<string, unknown>, now: Date) {
  const text = (name: string) => {
    const value = query[name];
    return typeof value === 'string' ? value : '';
  };
  const roomId = text('roomId') || null;
  const free = text('free');
  const from = text('from') === '' ? now : parseInstant(text('from'));
  const errors: FieldError[] = [];
  if (!['', 'true', 'false'].includes(free)) {
    errors.push({ path: 'query.free', rule: 'NOT_ALLOWED', message: 'Ce filtre est invalide.' });
  }
  if (!from) errors.push(invalidInstant('query.from'));
  if (!from || errors.length > 0) throw validationFailed(errors);
  return { roomId, free: free === '' ? null : free === 'true', from };
}
