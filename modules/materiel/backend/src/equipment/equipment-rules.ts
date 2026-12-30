import type { EquipmentState, MovementType } from '../generated/prisma/enums.js';

export const EQUIPMENT_STATES = [
  'available',
  'in_use',
  'broken',
  'under_maintenance',
  'retired',
] as const satisfies readonly EquipmentState[];

export interface Situation {
  state: EquipmentState;
  currentUserId: string | null;
  locationId: string;
}

export interface Movement {
  type: MovementType;
  userId: string | null;
  fromLocationId: string | null;
  toLocationId: string | null;
}

export type Plan =
  | { ok: true; next: Situation; movements: Movement[] }
  | { ok: false; field: 'state' | 'currentUserId'; message: string };

const assignable = (state: EquipmentState) => state === 'available' || state === 'in_use';

/**
 * Effet d'un enregistrement sur l'état, l'utilisateur, le lieu et l'historique (US04, US07).
 *
 * - affecter un matériel disponible ou en service le met « en service » ;
 * - retirer l'utilisateur d'un matériel en service le rend « disponible », sauf autre état choisi ;
 * - tout changement d'utilisateur ou de lieu crée une entrée ; les deux à la fois, deux entrées.
 *
 * `before` est `null` à la création. L'état demandé ne compte que s'il change : le formulaire renvoie
 * toujours tous ses champs.
 */
export function planChange(before: Situation | null, wanted: Partial<Situation>): Plan {
  const current: Situation = before ?? {
    state: wanted.state ?? 'available',
    currentUserId: null,
    locationId: wanted.locationId ?? '',
  };
  const userId = wanted.currentUserId === undefined ? current.currentUserId : wanted.currentUserId;
  const locationId = wanted.locationId ?? current.locationId;
  const stateChosen = wanted.state !== undefined && wanted.state !== before?.state;
  const chosen = wanted.state ?? current.state;
  const userChanged = userId !== current.currentUserId;

  let state = chosen;
  if (userId !== null && userChanged) {
    if (!assignable(current.state) || !assignable(chosen)) {
      return {
        ok: false,
        field: 'currentUserId',
        message: 'Seul un matériel disponible ou en service peut être affecté à un membre.',
      };
    }
    state = 'in_use';
  } else if (userId !== null && (chosen === 'available' || chosen === 'retired')) {
    return {
      ok: false,
      field: 'state',
      message: "Retirez d'abord l'utilisateur actuel de ce matériel.",
    };
  } else if (userId === null && userChanged && !stateChosen && current.state === 'in_use') {
    state = 'available';
  }

  const movements: Movement[] = [];
  if (userChanged) {
    movements.push({
      type: userId === null ? 'return' : 'assignment',
      userId: userId ?? current.currentUserId,
      fromLocationId: null,
      toLocationId: null,
    });
  }
  if (locationId !== current.locationId) {
    movements.push({
      type: 'relocation',
      userId: null,
      fromLocationId: current.locationId,
      toLocationId: locationId,
    });
  }
  return { ok: true, next: { state, currentUserId: userId, locationId }, movements };
}

/** État d'un matériel de nouveau utilisable après une panne ou une maintenance (décision D2). */
export const operationalState = (currentUserId: string | null): EquipmentState =>
  currentUserId === null ? 'available' : 'in_use';
