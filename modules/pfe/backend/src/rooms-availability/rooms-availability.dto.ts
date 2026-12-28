import { PatternParamPipe, rules, type BodyRules } from '../common/validation.js';

/**
 * Corps, paramètres et réponses des routes des salles ouvertes aux soutenances (contrat : tag
 * `rooms-availability`, schéma RoomAvailability). Règles reprises de l'ancien `SalleDto`
 * (code:apps/api/src/modules/soutenance/dto/soutenance.dto.ts) : le nom, le bâtiment et la capacité
 * sont désormais lus dans le référentiel (P2) ; restent l'ouverture, l'équipement et la remarque.
 */

/** Salle du référentiel et son ouverture aux soutenances (schéma RoomAvailability). */
export interface RoomAvailabilityView {
  roomId: string;
  /** Libellé et capacité lus dans le référentiel, `null` si inconnus (ou P2 injoignable). */
  label: string | null;
  capacity: number | null;
  available: boolean;
  equipment: string | null;
  remark: string | null;
}

export interface RoomAvailabilityInput {
  available: boolean;
  /** Absent ou vide : aucun équipement noté. */
  equipment?: string;
  /** Absente ou vide : aucune remarque. */
  remark?: string;
}

export const ROOM_AVAILABILITY_RULES = {
  available: rules.boolean('Indiquez si la salle est ouverte aux soutenances (true ou false).'),
  equipment: rules.optional(
    rules.string({ max: 200 }, "L'équipement fait 200 caractères au maximum."),
  ),
  remark: rules.optional(
    rules.string({ max: 200, multiline: true }, 'La remarque fait 200 caractères au maximum.'),
  ),
} satisfies BodyRules<RoomAvailabilityInput>;

/** `RoomId` du contrat : `sal-…`, 40 caractères au plus, sans espace ni caractère de contrôle (LOG-2). */
export const ROOM_ID_PATTERN = /^sal-[^\s\p{Cc}]{0,36}$/u;

/** Identifiant d'une salle dans un chemin (`RoomId` du contrat). */
export const roomIdPipe = () =>
  new PatternParamPipe(
    'roomId',
    ROOM_ID_PATTERN,
    "L'identifiant de la salle commence par sal- (40 caractères au maximum).",
  );
