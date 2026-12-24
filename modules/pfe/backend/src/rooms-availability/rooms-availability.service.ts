import { Inject, Injectable, Logger } from '@nestjs/common';
import { ErrorCode } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';
import { ActivityLogService } from '../activity-log/activity-log.service.js';
import type { Actor } from '../common/current-actor.js';
import { PfePrismaService } from '../database/pfe-prisma.service.js';
import type { DisponibiliteSalle } from '../generated/prisma/client.js';
import { ReferentielClient, type Room } from '../referentiel/referentiel.client.js';
import type { RoomAvailabilityInput, RoomAvailabilityView } from './rooms-availability.dto.js';

const collator = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });

/**
 * Salles ouvertes aux soutenances : les salles du référentiel (P2) et la décision de la scolarité
 * (`salles_disponibilite`, R18), une salle sans ligne étant ouverte par défaut. Reprend la partie
 * « salles » de code:apps/api/src/modules/soutenance/planning.service.ts (`salles`, `modifierSalle`) ;
 * le nom, le bâtiment et la capacité viennent désormais du référentiel, à la lecture.
 *
 * `openRooms` est la seule définition des salles candidates (R28), partagée par les créneaux libres
 * (CampaignsService) et la programmation des soutenances (DefensesService).
 */
@Injectable()
export class RoomsAvailabilityService {
  private readonly logger = new Logger('RoomsAvailabilityService');

  constructor(
    @Inject(PfePrismaService) private readonly prisma: PfePrismaService,
    @Inject(ActivityLogService) private readonly activityLog: ActivityLogService,
    @Inject(ReferentielClient) private readonly referentiel: ReferentielClient,
  ) {}

  /**
   * Salles en service du référentiel avec leur ouverture, plus les salles déclarées que P2 ne liste
   * pas (hors service ou inconnues : libellé `null`) ; par libellé, salles sans libellé à la fin.
   * P2 injoignable : les salles déclarées seulement.
   */
  async list(): Promise<{ data: RoomAvailabilityView[] }> {
    const { listed, others } = await this.snapshot();
    return { data: [...(listed ?? []), ...others].sort(byLabel) };
  }

  /**
   * Salles candidates aux soutenances (R28, ancien `salle.findMany({ where: { disponible: true } })`) :
   * les salles en service du référentiel (P2) moins celles que la scolarité a fermées ; P2
   * injoignable : repli sur les salles déclarées ouvertes, avec un avertissement.
   */
  async openRooms(): Promise<RoomAvailabilityView[]> {
    return (await this.overview()).open;
  }

  /**
   * Salles candidates (`open`, comme `openRooms`, par libellé) et toutes les salles connues (`all`,
   * comme `list`), en une seule lecture : pour vérifier une programmation et nommer une salle fermée.
   */
  async overview(): Promise<{ open: RoomAvailabilityView[]; all: RoomAvailabilityView[] }> {
    const { listed, others } = await this.snapshot();
    const all = [...(listed ?? []), ...others].sort(byLabel);
    if (listed === null) {
      this.logger.warn(
        'Référentiel (P2) injoignable : seules les salles déclarées ouvertes aux soutenances sont proposées.',
      );
      return { open: others.filter((room) => room.available).sort(byLabel), all };
    }
    return { open: listed.filter((room) => room.available).sort(byLabel), all };
  }

  /**
   * Ouvre ou ferme une salle aux soutenances (ancien `modifierSalle`) ; salle inconnue de P2 → 404,
   * référentiel injoignable → 503 (rien n'est enregistré sans vérification).
   */
  async set(
    actor: Actor,
    roomId: string,
    input: RoomAvailabilityInput,
  ): Promise<RoomAvailabilityView> {
    const found = await this.referentiel.findRoom(roomId);
    if (found.status === 'unreachable') {
      throw ApiException.fromCatalogue(
        ErrorCode.SERVICE_UNAVAILABLE,
        undefined,
        'Le référentiel est injoignable : la salle ne peut pas être vérifiée, réessayez plus tard.',
      );
    }
    if (found.status === 'unknown') {
      throw ApiException.fromCatalogue(
        ErrorCode.RESOURCE_NOT_FOUND,
        undefined,
        "Cette salle n'existe pas dans le référentiel.",
      );
    }
    const room = found.value;
    const data = {
      disponible: input.available,
      equipement: input.equipment || null,
      remarque: input.remark || null,
    };
    const saved = await this.prisma.$transaction(async (tx) => {
      const row = await tx.disponibiliteSalle.upsert({
        where: { roomId },
        create: { roomId, ...data },
        update: data,
      });
      await this.activityLog.write(
        {
          personId: actor.personId,
          category: 'PARAMETRE',
          action: 'Salle modifiée',
          object: roomId,
          detail: row.disponible
            ? 'Ouverte aux soutenances'
            : `Fermée aux soutenances${row.remarque ? ` : ${row.remarque}` : ''}`,
        },
        tx,
      );
      return row;
    });
    return toView(roomId, room, saved);
  }

  /**
   * Salles listées par P2 (`null` s'il ne répond pas), avec leur ouverture ; et les salles déclarées
   * que P2 ne liste pas (toutes les salles déclarées si P2 ne répond pas).
   */
  private async snapshot(): Promise<{
    listed: RoomAvailabilityView[] | null;
    others: RoomAvailabilityView[];
  }> {
    const [rooms, rows] = await Promise.all([
      this.referentiel.listRooms(),
      this.prisma.disponibiliteSalle.findMany({ orderBy: { roomId: 'asc' } }),
    ]);
    const rowOf = new Map(rows.map((row) => [row.roomId, row]));
    const listedIds = new Set(rooms?.map((room) => room.id) ?? []);
    return {
      listed: rooms?.map((room) => toView(room.id, room, rowOf.get(room.id))) ?? null,
      others: rows
        .filter((row) => !listedIds.has(row.roomId))
        .map((row) => toView(row.roomId, null, row)),
    };
  }
}

function toView(
  roomId: string,
  room: Room | null,
  row: DisponibiliteSalle | undefined,
): RoomAvailabilityView {
  return {
    roomId,
    label: room?.label ?? null,
    capacity: room?.capacity ?? null,
    available: row?.disponible ?? true,
    equipment: row?.equipement ?? null,
    remark: row?.remarque ?? null,
  };
}

/** Par libellé (ordre français, numéros dans l'ordre), salles sans libellé à la fin, par identifiant. */
function byLabel(a: RoomAvailabilityView, b: RoomAvailabilityView): number {
  return (
    Number(a.label === null) - Number(b.label === null) ||
    collator.compare(a.label ?? '', b.label ?? '') ||
    a.roomId.localeCompare(b.roomId)
  );
}
