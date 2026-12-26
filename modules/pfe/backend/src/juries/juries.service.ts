import { Inject, Injectable, Logger } from '@nestjs/common';
import { ErrorCode } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';
import { ActivityLogService, type PfeDb } from '../activity-log/activity-log.service.js';
import type { Actor } from '../common/current-actor.js';
import { PfePrismaService } from '../database/pfe-prisma.service.js';
import { ReferentielClient } from '../referentiel/referentiel.client.js';
import { personView, type PersonView } from '../subjects/subjects.dto.js';
import type { JuryEligibilityInput, JuryEligibilityView } from './juries.dto.js';

const collator = new Intl.Collator('fr', { sensitivity: 'base' });

/**
 * Éligibilité des enseignants aux jurys (R14) : une règle propre au PFE, et non une donnée de
 * personne. La scolarité enregistre une décision par enseignant (`jury_eligibilites`) ; un
 * enseignant sans ligne est éligible. Reprend l'ancien `Enseignant.jureAutorise`
 * (code:apps/api/src/modules/compte/compte.service.ts `autoriserJure`) et la liste des jurés
 * possibles (code:apps/api/src/modules/soutenance/planning.service.ts `jures`).
 *
 * Les soutenances de l'enseignant connecté (`juries/mine`) sont lues par DefensesService.
 */
@Injectable()
export class JuriesService {
  private readonly logger = new Logger('JuriesService');

  constructor(
    @Inject(PfePrismaService) private readonly prisma: PfePrismaService,
    @Inject(ActivityLogService) private readonly activityLog: ActivityLogService,
    @Inject(ReferentielClient) private readonly referentiel: ReferentielClient,
  ) {}

  /**
   * Décisions enregistrées, par identifiant, avec le nom de chaque enseignant (référentiel ; P2
   * injoignable : noms `null`, jamais d'erreur). Un enseignant retiré des jurys garde ainsi son nom,
   * alors qu'il ne figure plus parmi les jurés possibles.
   */
  async listEligibility(): Promise<{ data: JuryEligibilityView[] }> {
    const rows = await this.prisma.juryEligibilite.findMany({ orderBy: { teacherId: 'asc' } });
    const people = await this.referentiel.getPeople(rows.map((row) => row.teacherId));
    return {
      data: rows.map((row) => ({
        teacherId: row.teacherId,
        teacher: personView(row.teacherId, people.get(row.teacherId)),
        allowed: row.autorise,
      })),
    };
  }

  /**
   * Autorise ou retire un juré (ancien `autoriserJure`) ; enseignant inconnu du référentiel → 404,
   * référentiel injoignable → 503 (rien n'est enregistré sans vérification).
   * Journal : « Juré autorisé » ou « Juré retiré », objet = l'identifiant (jamais le nom).
   */
  async setEligibility(
    actor: Actor,
    teacherId: string,
    input: JuryEligibilityInput,
  ): Promise<JuryEligibilityView> {
    const teacher = await this.referentiel.findTeacher(teacherId);
    if (teacher.status === 'unreachable') {
      throw ApiException.fromCatalogue(
        ErrorCode.SERVICE_UNAVAILABLE,
        undefined,
        "Le référentiel est injoignable : l'enseignant ne peut pas être vérifié, réessayez plus tard.",
      );
    }
    if (teacher.status === 'unknown') {
      throw ApiException.fromCatalogue(
        ErrorCode.RESOURCE_NOT_FOUND,
        undefined,
        "Cet enseignant n'existe pas dans le référentiel.",
      );
    }
    const saved = await this.prisma.$transaction(async (tx) => {
      const row = await tx.juryEligibilite.upsert({
        where: { teacherId },
        create: { teacherId, autorise: input.allowed },
        update: { autorise: input.allowed },
      });
      await this.activityLog.write(
        {
          personId: actor.personId,
          category: 'PARAMETRE',
          action: row.autorise ? 'Juré autorisé' : 'Juré retiré',
          object: teacherId,
        },
        tx,
      );
      return row;
    });
    return {
      teacherId: saved.teacherId,
      teacher: personView(saved.teacherId, teacher.value),
      allowed: saved.autorise,
    };
  }

  /** Parmi `teacherIds`, ceux que la scolarité a retirés des jurys (sans ligne : éligibles). */
  async ineligibleAmong(teacherIds: string[], db: PfeDb = this.prisma): Promise<Set<string>> {
    const rows = await db.juryEligibilite.findMany({
      where: { teacherId: { in: [...new Set(teacherIds)] }, autorise: false },
      select: { teacherId: true },
    });
    return new Set(rows.map((row) => row.teacherId));
  }

  /**
   * Jurés possibles (ancien `jures`) : les enseignants en activité du référentiel, moins ceux que la
   * scolarité a retirés des jurys ; par nom puis prénom. P2 injoignable : repli sur les enseignants
   * déclarés autorisés (sans nom), avec un avertissement.
   */
  async eligibleJurors(): Promise<PersonView[]> {
    const [teachers, rows] = await Promise.all([
      this.referentiel.listTeachers(),
      this.prisma.juryEligibilite.findMany({ orderBy: { teacherId: 'asc' } }),
    ]);
    if (teachers === null) {
      this.logger.warn(
        'Référentiel (P2) injoignable : seuls les enseignants déclarés autorisés aux jurys sont proposés.',
      );
      return rows.filter((row) => row.autorise).map((row) => personView(row.teacherId, null));
    }
    const removed = new Set(rows.filter((row) => !row.autorise).map((row) => row.teacherId));
    return teachers
      .filter((teacher) => !removed.has(teacher.id))
      .sort(
        (a, b) =>
          collator.compare(a.lastName, b.lastName) ||
          collator.compare(a.firstName, b.firstName) ||
          a.id.localeCompare(b.id),
      )
      .map((teacher) => personView(teacher.id, teacher));
  }
}
