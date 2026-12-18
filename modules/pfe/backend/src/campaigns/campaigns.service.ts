import { Inject, Injectable } from '@nestjs/common';
import { ErrorCode, type FieldError } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';
import { ActivityLogService, type PfeDb } from '../activity-log/activity-log.service.js';
import type { Actor } from '../common/current-actor.js';
import {
  addDays,
  dayOf,
  localDay,
  localInstant,
  minutesOf,
  pfeTimeZone,
  readableDate,
  toDateColumn,
  toTime,
} from '../common/dates.js';
import { lockPlanning } from '../common/locks.js';
import { PFE_ERRORS } from '../common/pfe-errors.js';
import { validationFailed } from '../common/validation.js';
import { PfePrismaService } from '../database/pfe-prisma.service.js';
import type { Campagne, PlageSoutenance } from '../generated/prisma/client.js';
import { RoomsAvailabilityService } from '../rooms-availability/rooms-availability.service.js';
import type {
  CampaignInput,
  CampaignPhase,
  CampaignRef,
  CampaignView,
  DefenseDayView,
  DefenseSlotInput,
  DefenseSlotView,
  TimeSlotView,
} from './campaigns.dto.js';

/** Phases du calendrier, pour les règles des autres domaines (sujets, candidatures…). */
export interface CampaignPhases {
  /** Les enseignants peuvent proposer des sujets (jusqu'à la fin des propositions incluse). */
  proposalsOpen: boolean;
  /** Les sujets validés sont visibles des étudiants. */
  subjectsPublished: boolean;
  /** Les étudiants peuvent candidater (de l'ouverture à la clôture incluses). */
  applicationsOpen: boolean;
  applicationsClosed: boolean;
}

/** Phases d'une campagne pour un jour local « AAAA-MM-JJ » (ancien `CampagneService.phases`). */
export function campaignPhases(campaign: Campagne, today: string): CampaignPhases {
  return {
    proposalsOpen: today <= dayOf(campaign.finPropositions),
    subjectsPublished: today >= dayOf(campaign.publicationSujets),
    applicationsOpen:
      today >= dayOf(campaign.ouvertureCandidatures) &&
      today <= dayOf(campaign.clotureCandidatures),
    applicationsClosed: today > dayOf(campaign.clotureCandidatures),
  };
}

/**
 * Phase courante (`currentPhase` du contrat) : propositions jusqu'à leur date de fin, vérification
 * jusqu'à l'ouverture des candidatures, candidatures jusqu'à leur clôture, puis affectation jusqu'au
 * premier jour de soutenance (première plage ouverte), soutenances ensuite ; `closed` hors campagne active.
 */
export function currentPhase(
  campaign: Campagne,
  today: string,
  firstDefenseDay: string | null,
): CampaignPhase {
  if (!campaign.active) return 'closed';
  const phases = campaignPhases(campaign, today);
  if (phases.proposalsOpen) return 'proposals';
  if (today < dayOf(campaign.ouvertureCandidatures)) return 'review';
  if (phases.applicationsOpen) return 'applications';
  if (firstDefenseDay !== null && today >= firstDefenseDay) return 'defenses';
  return 'assignment';
}

/** `year` du contrat : l'année des soutenances, dernière année de `annee` (« 2026-2027 » → 2027). */
export function campaignYear(annee: string): number {
  const year = Number(/(\d{4})\s*$/.exec(annee)?.[1]);
  if (!Number.isInteger(year)) throw new Error(`Année de campagne illisible : « ${annee} »`);
  return year;
}

/** Heures de départ possibles dans une plage, toutes les 30 minutes (ancien `PlanningService.departs`). */
export function slotStartTimes(start: string, end: string, durationMinutes: number): string[] {
  const starts: string[] = [];
  for (let t = minutesOf(start); t + durationMinutes <= minutesOf(end); t += 30) {
    starts.push(toTime(t));
  }
  return starts;
}

/** Dates du calendrier d'une campagne (CampaignInput), « AAAA-MM-JJ ». */
export type CalendarInput = Pick<
  CampaignInput,
  'proposalsDeadline' | 'subjectsPublication' | 'applicationsOpening' | 'applicationsClosing'
>;

/**
 * Calendrier dans l'ordre des phases (LOG-5) : fin des propositions ≤ publication des sujets ≤
 * ouverture des candidatures < clôture. Chaque erreur porte sur la date qui suit la date dépassée.
 */
export function calendarErrors(input: CalendarInput): FieldError[] {
  const fields: FieldError[] = [];
  if (input.subjectsPublication < input.proposalsDeadline) {
    fields.push({
      path: 'subjectsPublication',
      rule: 'NOT_BEFORE_PROPOSALS_DEADLINE',
      message: `La publication des sujets ne peut pas précéder la fin des propositions (${readableDate(toDateColumn(input.proposalsDeadline))}).`,
    });
  }
  if (input.applicationsOpening < input.subjectsPublication) {
    fields.push({
      path: 'applicationsOpening',
      rule: 'NOT_BEFORE_SUBJECTS_PUBLICATION',
      message: 'Les candidatures ne peuvent pas ouvrir avant la publication des sujets.',
    });
  }
  if (input.applicationsClosing <= input.applicationsOpening) {
    fields.push({
      path: 'applicationsClosing',
      rule: 'AFTER_APPLICATIONS_OPENING',
      message: `La clôture doit être après le ${readableDate(toDateColumn(input.applicationsOpening))}.`,
    });
  }
  return fields;
}

/**
 * Plage de soutenance (LOG-6) : aujourd'hui ou plus tard (jour local `today` de l'établissement),
 * fin après le début. Une plage passée ne sert à rien et avancerait la phase « soutenances ».
 */
export function slotErrors(input: DefenseSlotInput, today: string): FieldError[] {
  const fields: FieldError[] = [];
  if (input.date < today) {
    fields.push({
      path: 'date',
      rule: 'NOT_IN_PAST',
      message: "La plage doit être aujourd'hui ou à une date à venir.",
    });
  }
  if (minutesOf(input.end) <= minutesOf(input.start)) {
    fields.push({
      path: 'end',
      rule: 'AFTER_START',
      message: "L'heure de fin doit suivre l'heure de début.",
    });
  }
  return fields;
}

const NO_CURRENT_CAMPAIGN =
  "Aucune campagne PFE n'est ouverte. La scolarité doit d'abord la préparer.";

type DefenseInterval = { debut: Date; fin: Date; roomId: string };

const overlaps = (defense: DefenseInterval, start: Date, end: Date) =>
  defense.debut < end && defense.fin > start;

/**
 * Créneaux d'un jour de soutenance (ancien `jours`, `creneaux`) : départs toutes les 30 minutes dans
 * chaque plage du jour, selon la durée des soutenances ; un créneau est libre si l'une des salles
 * ouvertes (`openRoomIds`) n'a aucune soutenance qui le chevauche.
 */
export function dayTimeSlots(
  date: string,
  daySlots: Pick<PlageSoutenance, 'debut' | 'fin'>[],
  defenses: DefenseInterval[],
  openRoomIds: string[],
  durationMinutes: number,
  timeZone: string,
): TimeSlotView[] {
  return daySlots.flatMap((slot) =>
    slotStartTimes(slot.debut, slot.fin, durationMinutes).map((start): TimeSlotView => {
      const from = localInstant(date, start, timeZone);
      const to = new Date(from.getTime() + durationMinutes * 60_000);
      const free = openRoomIds.some(
        (roomId) =>
          !defenses.some((defense) => defense.roomId === roomId && overlaps(defense, from, to)),
      );
      return { start, end: toTime(minutesOf(start) + durationMinutes), free };
    }),
  );
}

/**
 * Campagne en cours (calendrier et règles) et plages de soutenance.
 * Reprend code:apps/api/src/modules/campagne/campagne.service.ts et la partie « plages » de
 * code:apps/api/src/modules/soutenance/planning.service.ts.
 *
 * Une seule campagne est en cours : la campagne active (aucune route n'ouvre ni ne ferme de campagne).
 * Les plages ne sont pas rattachées à une campagne en base : ce sont celles de la campagne en cours.
 */
@Injectable()
export class CampaignsService {
  private readonly timeZone = pfeTimeZone();

  constructor(
    @Inject(PfePrismaService) private readonly prisma: PfePrismaService,
    @Inject(ActivityLogService) private readonly activityLog: ActivityLogService,
    @Inject(RoomsAvailabilityService) private readonly rooms: RoomsAvailabilityService,
  ) {}

  /** Campagne en cours (la campagne active), `null` s'il n'y en a pas. */
  findCurrent(db: PfeDb = this.prisma): Promise<Campagne | null> {
    return db.campagne.findFirst({ where: { active: true }, orderBy: { id: 'desc' } });
  }

  /** Campagne en cours (la campagne active) ; 404 s'il n'y en a pas. */
  async current(db: PfeDb = this.prisma): Promise<Campagne> {
    const campaign = await this.findCurrent(db);
    if (!campaign) {
      throw ApiException.fromCatalogue(
        ErrorCode.RESOURCE_NOT_FOUND,
        undefined,
        NO_CURRENT_CAMPAIGN,
      );
    }
    return campaign;
  }

  /** Jour local de l'établissement, « AAAA-MM-JJ ». */
  today(): string {
    return localDay(new Date(), this.timeZone);
  }

  phases(campaign: Campagne): CampaignPhases {
    return campaignPhases(campaign, this.today());
  }

  async getCurrent(): Promise<CampaignView> {
    return this.view(await this.current());
  }

  /** Campagne au format du contrat (schéma Campaign), phase courante comprise. */
  async view(campaign: Campagne): Promise<CampaignView> {
    return this.toView(campaign, await this.firstDefenseDay());
  }

  async updateCurrent(actor: Actor, input: CampaignInput): Promise<CampaignView> {
    const campaign = await this.current();

    const fields = calendarErrors(input);
    if (input.minSubjectsPerTeacher > input.maxSubjectsPerTeacher) {
      fields.push({
        path: 'minSubjectsPerTeacher',
        rule: 'NOT_ABOVE_MAXIMUM',
        message: 'Le minimum de sujets ne peut pas dépasser le maximum.',
      });
    }
    const [first] = fields;
    if (first) throw validationFailed(fields, first.message);

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.campagne.update({
        where: { id: campaign.id },
        data: {
          finPropositions: toDateColumn(input.proposalsDeadline),
          publicationSujets: toDateColumn(input.subjectsPublication),
          ouvertureCandidatures: toDateColumn(input.applicationsOpening),
          clotureCandidatures: toDateColumn(input.applicationsClosing),
          maxCandidatures: input.maxApplicationsPerStudent,
          minSujetsParEnseignant: input.minSubjectsPerTeacher,
          maxSujetsParEnseignant: input.maxSubjectsPerTeacher,
          maxEtudiantsParSujet: input.maxStudentsPerSubject,
          dureeSoutenanceMin: input.defenseDurationMinutes,
          tailleMaxMemoireMo: input.maxThesisSizeMb,
          tailleMaxDocumentMo: input.maxDocumentSizeMb,
          remplacementAutorise: input.documentReplacementAllowed,
        },
      });
      await this.activityLog.write(
        {
          personId: actor.personId,
          category: 'PARAMETRE',
          action: 'Paramètres de la campagne modifiés',
          object: `Campagne ${campaign.annee}`,
          detail: `Candidatures du ${readableDate(saved.ouvertureCandidatures)} au ${readableDate(saved.clotureCandidatures)}`,
        },
        tx,
      );
      return saved;
    });
    return this.toView(updated, await this.firstDefenseDay());
  }

  // ---------------------------------------------------------------- Plages de soutenance

  /** Jours de soutenance : plages, soutenances par plage et créneaux libres (ancien `jours`). */
  async listDefenseSlots(ref: CampaignRef): Promise<{ data: DefenseDayView[] }> {
    const campaign = await this.campaignForSlots(ref, 'read');
    const [slots, defenses, openRooms] = await Promise.all([
      this.prisma.plageSoutenance.findMany({ orderBy: [{ date: 'asc' }, { debut: 'asc' }] }),
      this.prisma.soutenance.findMany({ select: { debut: true, fin: true, roomId: true } }),
      this.openRoomIds(),
    ]);

    const days = [
      ...new Set([
        ...slots.map((slot) => dayOf(slot.date)),
        ...defenses.map((defense) => localDay(defense.debut, this.timeZone)),
      ]),
    ].sort();
    const duration = campaign.dureeSoutenanceMin;

    const data = days.map((date) => {
      const ofDay = slots.filter((slot) => dayOf(slot.date) === date);
      const freeTimeSlots = dayTimeSlots(date, ofDay, defenses, openRooms, duration, this.timeZone);
      return {
        date,
        slots: ofDay.map((slot) => this.toSlotView(slot, defenses)),
        freeTimeSlots,
      };
    });
    return { data };
  }

  /**
   * Créneaux d'un jour, libres ou non (ancien `creneaux`), pour programmer une soutenance : plages de
   * ce jour, durée de la campagne en cours ; aucun créneau sans campagne en cours. `openRoomIds` :
   * salles ouvertes déjà lues par l'appelant (sinon lues ici).
   */
  async timeSlotsOn(date: string, openRoomIds?: string[]): Promise<TimeSlotView[]> {
    const campaign = await this.findCurrent();
    if (!campaign) return [];
    const from = localInstant(date, '00:00', this.timeZone);
    const to = localInstant(addDays(date, 1), '00:00', this.timeZone);
    const [slots, defenses, openRooms] = await Promise.all([
      this.prisma.plageSoutenance.findMany({
        where: { date: toDateColumn(date) },
        orderBy: { debut: 'asc' },
      }),
      this.prisma.soutenance.findMany({
        where: { debut: { lt: to }, fin: { gt: from } },
        select: { debut: true, fin: true, roomId: true },
      }),
      openRoomIds ?? this.openRoomIds(),
    ]);
    return dayTimeSlots(
      date,
      slots,
      defenses,
      openRooms,
      campaign.dureeSoutenanceMin,
      this.timeZone,
    );
  }

  async createDefenseSlot(
    actor: Actor,
    ref: CampaignRef,
    input: DefenseSlotInput,
  ): Promise<DefenseSlotView> {
    await this.campaignForSlots(ref, 'write');
    const fields = slotErrors(input, this.today());
    const [first] = fields;
    if (first) throw validationFailed(fields, first.message);

    try {
      return await this.prisma.$transaction(async (tx) => {
        // Sous le verrou du planning (seul verrou pris ici, R36) : deux ouvertures simultanées ne
        // se chevauchent pas, et une programmation en cours voit la plage telle qu'elle est.
        await lockPlanning(tx);
        const sameDay = await tx.plageSoutenance.findMany({
          where: { date: toDateColumn(input.date) },
          orderBy: { debut: 'asc' },
        });
        const overlapping = sameDay.find(
          (slot) =>
            minutesOf(slot.debut) < minutesOf(input.end) &&
            minutesOf(slot.fin) > minutesOf(input.start),
        );
        if (overlapping) throw this.slotOverlap(input.date, overlapping.debut, overlapping.fin);

        const slot = await tx.plageSoutenance.create({
          data: { date: toDateColumn(input.date), debut: input.start, fin: input.end },
        });
        await this.activityLog.write(
          {
            personId: actor.personId,
            category: 'PARAMETRE',
            action: 'Plage de soutenances ajoutée',
            object: readableDate(slot.date),
            detail: `${slot.debut} – ${slot.fin}`,
          },
          tx,
        );
        const defenses = await tx.soutenance.findMany({
          where: this.slotDefensesWhere(slot),
          select: { debut: true, fin: true, roomId: true },
        });
        return this.toSlotView(slot, defenses);
      });
    } catch (error) {
      // Création simultanée d'une plage au même début (contrainte unique date + début).
      if ((error as { code?: unknown }).code !== 'P2002') throw error;
      const existing = await this.prisma.plageSoutenance.findUnique({
        where: { date_debut: { date: toDateColumn(input.date), debut: input.start } },
      });
      throw this.slotOverlap(input.date, input.start, existing?.fin ?? input.end);
    }
  }

  async deleteDefenseSlot(actor: Actor, ref: CampaignRef, slotId: number): Promise<void> {
    await this.campaignForSlots(ref, 'write');
    await this.prisma.$transaction(async (tx) => {
      // Sous le verrou du planning (seul verrou pris ici, R36), comme la programmation qui vérifie
      // la plage : une soutenance ne peut pas arriver dans une plage en cours de suppression.
      await lockPlanning(tx);
      const slot = await tx.plageSoutenance.findUnique({ where: { id: slotId } });
      if (!slot) {
        throw ApiException.fromCatalogue(
          ErrorCode.RESOURCE_NOT_FOUND,
          undefined,
          "Cette plage n'existe pas.",
        );
      }
      const defenseCount = await tx.soutenance.count({ where: this.slotDefensesWhere(slot) });
      if (defenseCount > 0) {
        throw ApiException.fromCatalogue(
          ErrorCode.RESOURCE_CONFLICT,
          { defenseCount },
          defenseCount === 1
            ? "1 soutenance est programmée dans cette plage : déplacez-la d'abord."
            : `${defenseCount} soutenances sont programmées dans cette plage : déplacez-les d'abord.`,
        );
      }
      await tx.plageSoutenance.delete({ where: { id: slot.id } });
      await this.activityLog.write(
        {
          personId: actor.personId,
          category: 'PARAMETRE',
          action: 'Plage de soutenances supprimée',
          object: readableDate(slot.date),
          detail: `${slot.debut} – ${slot.fin}`,
        },
        tx,
      );
    });
  }

  // ---------------------------------------------------------------- Interne

  /**
   * Campagne d'un chemin `campaigns/{campaignId}/defense-slots`. Les plages sont celles de la campagne
   * en cours : `current` ou son identifiant. Campagne inconnue → 404 ; campagne close → 404 en lecture
   * (ses plages ne sont pas conservées), 409 PFE_CAMPAIGN_CLOSED en écriture.
   */
  private async campaignForSlots(ref: CampaignRef, mode: 'read' | 'write'): Promise<Campagne> {
    if (ref === 'current') return this.current();
    const campaign = await this.prisma.campagne.findUnique({ where: { id: ref } });
    if (!campaign) {
      throw ApiException.fromCatalogue(
        ErrorCode.RESOURCE_NOT_FOUND,
        undefined,
        "Cette campagne n'existe pas.",
      );
    }
    if (campaign.active) return campaign;
    if (mode === 'read') {
      throw ApiException.fromCatalogue(
        ErrorCode.RESOURCE_NOT_FOUND,
        undefined,
        "Les plages de soutenance d'une campagne close ne sont pas conservées.",
      );
    }
    throw new ApiException(
      409,
      PFE_ERRORS.CAMPAIGN_CLOSED,
      `La campagne ${campaign.annee} est close : ses plages de soutenance ne se modifient plus.`,
    );
  }

  /**
   * Salles ouvertes aux soutenances (R28) : RoomsAvailabilityService.openRooms (salles en service du
   * référentiel moins celles que la scolarité a fermées ; P2 injoignable : salles déclarées ouvertes).
   */
  private async openRoomIds(): Promise<string[]> {
    return (await this.rooms.openRooms()).map((room) => room.roomId);
  }

  private async firstDefenseDay(): Promise<string | null> {
    const first = await this.prisma.plageSoutenance.findFirst({
      orderBy: [{ date: 'asc' }, { debut: 'asc' }],
      select: { date: true },
    });
    return first ? dayOf(first.date) : null;
  }

  /** Soutenances qui chevauchent une plage (heure locale de l'établissement). */
  private slotDefensesWhere(slot: PlageSoutenance) {
    const date = dayOf(slot.date);
    return {
      debut: { lt: localInstant(date, slot.fin, this.timeZone) },
      fin: { gt: localInstant(date, slot.debut, this.timeZone) },
    };
  }

  private toSlotView(slot: PlageSoutenance, defenses: DefenseInterval[]): DefenseSlotView {
    const date = dayOf(slot.date);
    const start = localInstant(date, slot.debut, this.timeZone);
    const end = localInstant(date, slot.fin, this.timeZone);
    return {
      id: slot.id,
      date,
      start: slot.debut,
      end: slot.fin,
      defenseCount: defenses.filter((defense) => overlaps(defense, start, end)).length,
    };
  }

  private slotOverlap(date: string, start: string, end: string): ApiException {
    return ApiException.fromCatalogue(
      ErrorCode.RESOURCE_CONFLICT,
      { date, start, end },
      `Cette plage chevauche celle de ${start} à ${end} le même jour.`,
    );
  }

  private toView(campaign: Campagne, firstDefenseDay: string | null): CampaignView {
    return {
      id: campaign.id,
      year: campaignYear(campaign.annee),
      status: campaign.active ? 'open' : 'closed',
      currentPhase: currentPhase(campaign, this.today(), firstDefenseDay),
      proposalsDeadline: dayOf(campaign.finPropositions),
      subjectsPublication: dayOf(campaign.publicationSujets),
      applicationsOpening: dayOf(campaign.ouvertureCandidatures),
      applicationsClosing: dayOf(campaign.clotureCandidatures),
      maxApplicationsPerStudent: campaign.maxCandidatures,
      minSubjectsPerTeacher: campaign.minSujetsParEnseignant,
      maxSubjectsPerTeacher: campaign.maxSujetsParEnseignant,
      maxStudentsPerSubject: campaign.maxEtudiantsParSujet,
      defenseDurationMinutes: campaign.dureeSoutenanceMin,
      maxThesisSizeMb: campaign.tailleMaxMemoireMo,
      maxDocumentSizeMb: campaign.tailleMaxDocumentMo,
      documentReplacementAllowed: campaign.remplacementAutorise,
    };
  }
}
