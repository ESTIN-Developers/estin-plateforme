import { Injectable } from '@nestjs/common';
import type { FieldError } from '@estin/shell-errors';
import { lockStudent } from '../applications/application-status.js';
import { recordAudit } from '../audit/audit.js';
import { ACADEMIC_YEAR_PATTERN, academicYearOf } from '../common/academic-year.js';
import { isAdmin, isStudent, isTeacher, type Caller } from '../common/caller.js';
import { Clock } from '../common/clock.js';
import { assertUuid, assertValid, moduleError, notFound } from '../common/errors.js';
import { PrismaService, type Tx } from '../database/prisma.service.js';
import { lockPfeFile } from '../documents/pfe-file.js';
import type { Prisma } from '../generated/prisma/client.js';
import { notify } from '../notifications/notifications.service.js';
import { ReferenceData, specialtyOfStudent } from '../reference/reference-data.js';
import type { Specialty } from '../reference/specialties.js';
import {
  HOME_COUNTRY,
  INTERNSHIP_STATUSES,
  OPEN_STATUSES,
  contentErrors,
  formatDay,
  parseDay,
  readContent,
  readDecision,
  type InternshipContent,
  type InternshipStatus,
} from './internship-rules.js';

export interface InternshipQuery {
  status?: string;
  /** Scolarité seulement. Absent : l'année en cours ; `all` : toutes. */
  academicYear?: string;
}

export interface InternshipView extends InternshipContent {
  id: string;
  studentId: string;
  assignmentId: string;
  subjectId: string;
  subjectTitle: string;
  supervisorId: string;
  /** Celle du sujet de PFE, quelles que soient les dates du stage. */
  academicYear: string;
  status: InternshipStatus;
  partnershipConfirmed: boolean | null;
  specialty: Specialty | null;
  reason: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

const WITH_ASSIGNMENT = {
  assignment: { include: { subject: true } },
} as const satisfies Prisma.InternshipInclude;
type InternshipRow = Prisma.InternshipGetPayload<{ include: typeof WITH_ASSIGNMENT }>;
type Specialties = ReadonlyMap<string, Specialty | null>;

const UNKNOWN = "Cette déclaration de stage n'existe pas.";

const statusConflict = () =>
  moduleError(
    409,
    'INTERNSHIP_STATUS_INVALID',
    'Cette déclaration n’est plus en attente. Actualisez la page pour voir où elle en est.',
  );

/** L'affectation peut être annulée pendant l'attente : aucune convention ne suit un PFE qui n'existe plus. */
function assertStillAssigned(row: InternshipRow): void {
  if (row.assignment.status === 'active') return;
  throw moduleError(
    409,
    'INTERNSHIP_ASSIGNMENT_CANCELLED',
    'L’affectation de ce PFE a été annulée : la déclaration ne peut plus qu’être retirée ou refusée.',
  );
}

/** Les deux jours passent en `Date` pour Prisma ; ils ont déjà été vérifiés. */
function dataOf(content: InternshipContent) {
  const startsOn = parseDay(content.startsOn);
  const endsOn = parseDay(content.endsOn);
  if (!startsOn || !endsOn) throw new Error('Déclaration enregistrée sans avoir été vérifiée.');
  return { ...content, startsOn, endsOn };
}

function toView(row: InternshipRow, specialties: Specialties): InternshipView {
  const { assignment } = row;
  return {
    id: row.id,
    studentId: assignment.studentId,
    assignmentId: row.assignmentId,
    subjectId: assignment.subjectId,
    subjectTitle: assignment.subject.title,
    supervisorId: assignment.subject.supervisorId,
    academicYear: assignment.subject.academicYear,
    status: row.status as InternshipStatus,
    organizationName: row.organizationName,
    organizationAddress: row.organizationAddress,
    organizationCountry: row.organizationCountry,
    representativeName: row.representativeName,
    organizationPhone: row.organizationPhone,
    organizationEmail: row.organizationEmail,
    coSupervisorName: row.coSupervisorName,
    coSupervisorPosition: row.coSupervisorPosition,
    coSupervisorEmail: row.coSupervisorEmail,
    coSupervisorPhone: row.coSupervisorPhone,
    topic: row.topic,
    workProgram: row.workProgram,
    startsOn: formatDay(row.startsOn),
    endsOn: formatDay(row.endsOn),
    confidentialReport: row.confidentialReport,
    partnershipConfirmed: row.partnershipConfirmed,
    specialty: specialties.get(assignment.studentId) ?? null,
    reason: row.reason,
    decidedBy: row.decidedBy,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function queryErrors({ status, academicYear }: InternshipQuery): FieldError[] {
  const errors: FieldError[] = [];
  const invalid = (path: string) =>
    errors.push({ path, rule: 'NOT_ALLOWED', message: 'Ce filtre est invalide.' });
  if (status && !(INTERNSHIP_STATUSES as readonly string[]).includes(status)) {
    invalid('query.status');
  }
  if (academicYear && academicYear !== 'all' && !ACADEMIC_YEAR_PATTERN.test(academicYear)) {
    invalid('query.academicYear');
  }
  return errors;
}

/** En attente d'abord, de la plus ancienne à la plus récente ; l'ordre reçu est gardé ensuite. */
function pendingFirst(rows: InternshipRow[]): InternshipRow[] {
  const pending = rows.filter((row) => row.status === 'submitted');
  pending.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  return [...pending, ...rows.filter((row) => row.status !== 'submitted')];
}

/**
 * Déclaration du stage de PFE (PFE-34) : à l'ESTIN, le PFE est un stage dans un organisme d'accueil,
 * sous convention tripartite et double encadrement. Toute écriture se fait sous le verrou de
 * l'affectation : une déclaration, sa correction et la décision passent l'une après l'autre.
 */
@Injectable()
export class InternshipsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reference: ReferenceData,
    private readonly clock: Clock,
  ) {}

  /**
   * - scolarité : l'année demandée, en attente d'abord ;
   * - enseignant : les stages des PFE qu'il encadre cette année (affectation active) ;
   * - étudiant : ses déclarations, toutes années.
   */
  async list(caller: Caller, query: InternshipQuery): Promise<InternshipView[]> {
    assertValid(queryErrors(query));
    const where: Prisma.InternshipWhereInput = {};
    if (query.status) where.status = query.status;
    if (isAdmin(caller)) {
      const academicYear = query.academicYear || this.currentYear();
      if (academicYear !== 'all') where.assignment = { subject: { academicYear } };
    } else if (isTeacher(caller)) {
      const subject = { supervisorId: caller.personId, academicYear: this.currentYear() };
      where.assignment = { status: 'active', subject };
    } else {
      where.assignment = { studentId: caller.personId };
    }
    const rows = await this.prisma.internship.findMany({
      where,
      include: WITH_ASSIGNMENT,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
    const specialties = await this.specialtiesOf(
      caller,
      rows.map((row) => row.assignment.studentId),
    );
    return (isAdmin(caller) ? pendingFirst(rows) : rows).map((row) => toView(row, specialties));
  }

  async get(caller: Caller, id: string): Promise<InternshipView> {
    assertUuid(id, UNKNOWN);
    const row = await this.prisma.internship.findUnique({
      where: { id },
      include: WITH_ASSIGNMENT,
    });
    if (!row || !this.canSee(caller, row)) throw notFound(UNKNOWN);
    return this.present(caller, row);
  }

  /** Il faut une affectation active, et au plus une déclaration en attente ou validée par PFE. */
  async declare(caller: Caller, body: unknown): Promise<InternshipView> {
    const content = readContent(body);
    assertValid(contentErrors(content));
    const row = await this.prisma.$transaction(async (tx) => {
      const assignmentId = await this.lockActiveAssignment(tx, caller);
      const open = await tx.internship.count({
        where: { assignmentId, status: { in: [...OPEN_STATUSES] } },
      });
      if (open > 0) {
        throw moduleError(
          409,
          'INTERNSHIP_ALREADY_DECLARED',
          'Votre PFE a déjà un stage en attente ou validé. Corrigez ou retirez la déclaration en attente.',
        );
      }
      return tx.internship.create({
        data: { ...dataOf(content), assignmentId, updatedAt: this.clock.now() },
        include: WITH_ASSIGNMENT,
      });
    });
    return this.present(caller, row);
  }

  /** L'auteur corrige sa déclaration tant qu'elle est en attente. */
  async update(caller: Caller, id: string, body: unknown): Promise<InternshipView> {
    const content = readContent(body);
    assertValid(contentErrors(content));
    const row = await this.prisma.$transaction(async (tx) => {
      assertStillAssigned(await this.lockOwnPending(tx, caller, id));
      return tx.internship.update({
        where: { id },
        data: { ...dataOf(content), updatedAt: this.clock.now() },
        include: WITH_ASSIGNMENT,
      });
    });
    return this.present(caller, row);
  }

  /** L'auteur retire sa déclaration en attente ; une convention validée ne se retire plus ici. */
  async withdraw(caller: Caller, id: string): Promise<InternshipView> {
    const row = await this.prisma.$transaction(async (tx) => {
      await this.lockOwnPending(tx, caller, id);
      return tx.internship.update({
        where: { id },
        data: { status: 'withdrawn', updatedAt: this.clock.now() },
        include: WITH_ASSIGNMENT,
      });
    });
    return this.present(caller, row);
  }

  /**
   * La scolarité valide ou refuse une déclaration en attente. Un stage à l'étranger n'est validé que
   * si elle confirme l'accord de partenariat signé avec l'organisme (convention, art. 2).
   */
  async decide(caller: Caller, id: string, body: unknown): Promise<InternshipView> {
    const { status, reason, partnershipConfirmed } = readDecision(body);
    const row = await this.prisma.$transaction(async (tx) => {
      const current = await this.lock(tx, id);
      if (current.status !== 'submitted') throw statusConflict();
      if (status === 'approved') assertStillAssigned(current);
      const abroad = current.organizationCountry !== HOME_COUNTRY;
      const needsPartnership = status === 'approved' && abroad;
      if (needsPartnership && !partnershipConfirmed) {
        throw moduleError(
          409,
          'INTERNSHIP_PARTNERSHIP_REQUIRED',
          'Ce stage est à l’étranger : confirmez l’accord de partenariat signé avant de le valider.',
        );
      }
      const now = this.clock.now();
      const decided = await tx.internship.update({
        where: { id },
        data: {
          status,
          reason,
          partnershipConfirmed: needsPartnership ? true : null,
          decidedBy: caller.personId,
          decidedAt: now,
          updatedAt: now,
        },
        include: WITH_ASSIGNMENT,
      });
      await this.recordDecision(tx, caller, decided);
      return decided;
    });
    return this.present(caller, row);
  }

  private async recordDecision(tx: Tx, caller: Caller, row: InternshipRow): Promise<void> {
    const { studentId, subjectId, subject } = row.assignment;
    const type = row.status === 'approved' ? 'internship_approved' : 'internship_rejected';
    const shared = {
      title: subject.title,
      organization: row.organizationName,
      ...(row.reason ? { reason: row.reason } : {}),
    };
    await recordAudit(tx, {
      actorId: caller.personId,
      action: type,
      entityType: 'internship',
      entityId: row.id,
      details: {
        ...shared,
        studentId,
        country: row.organizationCountry,
        ...(row.partnershipConfirmed ? { partnershipConfirmed: 'true' } : {}),
      },
    });
    await notify(tx, {
      recipientId: studentId,
      type,
      params: { ...shared, subjectId, internshipId: row.id },
      link: `/stages/${row.id}`,
    });
  }

  private currentYear(): string {
    return academicYearOf(this.clock.now());
  }

  /** L'encadrant ne voit que les stages de l'année dont l'affectation est toujours active. */
  private canSee(caller: Caller, { assignment }: InternshipRow): boolean {
    if (isAdmin(caller)) return true;
    if (!isTeacher(caller)) return assignment.studentId === caller.personId;
    return (
      assignment.status === 'active' &&
      assignment.subject.supervisorId === caller.personId &&
      assignment.subject.academicYear === this.currentYear()
    );
  }

  /** Affectation active de l'étudiant, verrouillée jusqu'à la fin de la transaction. */
  private async lockActiveAssignment(tx: Tx, caller: Caller): Promise<string> {
    await lockStudent(tx, caller.personId);
    const active = await tx.assignment.findFirst({
      where: { studentId: caller.personId, status: 'active' },
      select: { id: true },
    });
    // Relu sous verrou : la scolarité a pu l'annuler entre-temps.
    const file = active && (await lockPfeFile(tx, active.id));
    if (file?.status === 'active') return file.id;
    throw moduleError(
      409,
      'INTERNSHIP_ASSIGNMENT_REQUIRED',
      'La déclaration de stage s’ouvre une fois votre sujet de PFE affecté.',
    );
  }

  /** Verrouille l'affectation de la déclaration, puis relit celle-ci. */
  private async lock(tx: Tx, id: string): Promise<InternshipRow> {
    assertUuid(id, UNKNOWN);
    const found = await tx.internship.findUnique({
      where: { id },
      select: { assignmentId: true },
    });
    if (!found) throw notFound(UNKNOWN);
    await lockPfeFile(tx, found.assignmentId);
    return tx.internship.findUniqueOrThrow({ where: { id }, include: WITH_ASSIGNMENT });
  }

  /** La déclaration d'un autre répond 404 : son existence ne doit pas se deviner. */
  private async lockOwnPending(tx: Tx, caller: Caller, id: string): Promise<InternshipRow> {
    const row = await this.lock(tx, id);
    if (row.assignment.studentId !== caller.personId) throw notFound(UNKNOWN);
    if (row.status !== 'submitted') throw statusConflict();
    return row;
  }

  private async present(caller: Caller, row: InternshipRow): Promise<InternshipView> {
    return toView(row, await this.specialtiesOf(caller, [row.assignment.studentId]));
  }

  /**
   * La spécialité ne remplit qu'une ligne de la convention : inconnue du référentiel, ou référentiel
   * en panne (il la journalise), la demande aboutit avec `specialty: null` et la ligne se remplit à
   * la main. Un étudiant ne peut lire que sa fiche, et ne voit ici que ses déclarations.
   */
  private async specialtiesOf(caller: Caller, studentIds: string[]): Promise<Specialties> {
    if (studentIds.length === 0) return new Map();
    try {
      if (isStudent(caller)) {
        return new Map([[caller.personId, await this.reference.specialtyOf(caller)]]);
      }
      const students = await this.reference.students(caller, studentIds);
      return new Map([...students].map(([id, student]) => [id, specialtyOfStudent(student)]));
    } catch {
      return new Map();
    }
  }
}
