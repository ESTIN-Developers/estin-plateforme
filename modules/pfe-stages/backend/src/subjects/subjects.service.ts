import { Injectable } from '@nestjs/common';
import type { FieldError } from '@estin/shell-errors';
import { recordAudit } from '../audit/audit.js';
import { ACADEMIC_YEAR_PATTERN, academicYearOf } from '../common/academic-year.js';
import { isAdmin, isStudent, isTeacher, type Caller } from '../common/caller.js';
import { Clock } from '../common/clock.js';
import { assertUuid, assertValid, forbidden, moduleError, notFound } from '../common/errors.js';
import { acquireLock } from '../database/locks.js';
import { PrismaService, type Tx } from '../database/prisma.service.js';
import type { Prisma, Subject } from '../generated/prisma/client.js';
import { notify } from '../notifications/notifications.service.js';
import { ReferenceData } from '../reference/reference-data.js';
import { isSpecialty } from '../reference/specialties.js';
import {
  DECISIONS,
  DOMAINS,
  PUBLIC_STATUSES,
  SLOT_STATUSES,
  SUBJECT_STATUSES,
  YEARLY_LIMIT,
  canTransition,
  draftErrors,
  isEditable,
  readContent,
  readDecision,
  submissionErrors,
  type SubjectContent,
  type SubjectStatus,
} from './subject-rules.js';
import { UNKNOWN_SUBJECT, lockSubject, setSubjectStatus } from './subject-status.js';

export interface SubjectQuery {
  q?: string;
  technology?: string;
  domain?: string;
  status?: string;
  specialty?: string;
  supervisorId?: string;
  /** Absent : l'année en cours ; `all` : toutes (enseignants et scolarité). */
  academicYear?: string;
}

export interface SubjectView extends SubjectContent {
  id: string;
  academicYear: string;
  status: SubjectStatus;
  reason: string | null;
  supervisorId: string;
  sourceId: string | null;
  submittedAt: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubjectEventView {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  actorId: string;
  reason: string | null;
  createdAt: string;
}

const statusConflict = () =>
  moduleError(
    409,
    'SUBJECT_STATUS_INVALID',
    'Le statut actuel du sujet ne permet pas cette action. Actualisez la page pour voir où il en est.',
  );

const statusOf = (subject: Subject) => subject.status as SubjectStatus;
/** `%`, `_` et `\` cherchés tels quels : Prisma ne les échappe pas. */
const literal = (text: string) => text.replace(/[\\%_]/g, '\\$&');

function contentOf(subject: Subject): SubjectContent {
  const { title, description, problem, objectives, technologies } = subject;
  const { prerequisites, constraints, domain, capacity, specialties } = subject;
  return {
    title,
    description,
    problem,
    objectives,
    technologies,
    prerequisites,
    constraints,
    domain,
    capacity,
    specialties,
  };
}

function toView(subject: Subject): SubjectView {
  return {
    id: subject.id,
    ...contentOf(subject),
    academicYear: subject.academicYear,
    status: statusOf(subject),
    reason: subject.reason,
    supervisorId: subject.supervisorId,
    sourceId: subject.sourceId,
    submittedAt: subject.submittedAt?.toISOString() ?? null,
    decidedAt: subject.decidedAt?.toISOString() ?? null,
    createdAt: subject.createdAt.toISOString(),
    updatedAt: subject.updatedAt.toISOString(),
  };
}

function queryErrors(query: SubjectQuery): FieldError[] {
  const checks: [keyof SubjectQuery, (value: string) => boolean][] = [
    ['domain', (value) => (DOMAINS as readonly string[]).includes(value)],
    ['status', (value) => (SUBJECT_STATUSES as readonly string[]).includes(value)],
    ['specialty', isSpecialty],
    ['academicYear', (value) => value === 'all' || ACADEMIC_YEAR_PATTERN.test(value)],
  ];
  return checks.flatMap(([field, isValid]) => {
    const value = query[field];
    if (!value || isValid(value)) return [];
    return [{ path: `query.${field}`, rule: 'NOT_ALLOWED', message: 'Ce filtre est invalide.' }];
  });
}

/**
 * Sujets de PFE : rédaction, soumission, vérification par la scolarité, réutilisation, et ce que
 * chaque rôle peut voir. Les règles sensibles aux accès concurrents s'appliquent sous verrou.
 */
@Injectable()
export class SubjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reference: ReferenceData,
    private readonly clock: Clock,
  ) {}

  /**
   * - scolarité : tous les sujets ;
   * - enseignant : les siens (`academicYear=all` pour en réutiliser un) ;
   * - étudiant : validés ou complets, de l'année en cours, ouverts à sa spécialité.
   */
  async list(caller: Caller, query: SubjectQuery): Promise<SubjectView[]> {
    assertValid(queryErrors(query));
    const currentYear = this.currentYear();
    const where: Prisma.SubjectWhereInput = {};
    if (query.domain) where.domain = query.domain;
    if (query.specialty) where.specialties = { has: query.specialty };
    if (query.supervisorId) where.supervisorId = query.supervisorId;
    if (query.q) {
      const contains = literal(query.q);
      where.OR = [
        { title: { contains, mode: 'insensitive' } },
        { description: { contains, mode: 'insensitive' } },
      ];
    }

    if (isAdmin(caller) || isTeacher(caller)) {
      if (!isAdmin(caller)) where.supervisorId = caller.personId;
      if (query.status) where.status = query.status;
      if (query.academicYear !== 'all') where.academicYear = query.academicYear || currentYear;
    } else {
      const status = PUBLIC_STATUSES.find((value) => value === query.status);
      where.status = status ?? { in: [...PUBLIC_STATUSES] };
      where.academicYear = currentYear;
      const specialty = await this.reference.specialtyOf(caller);
      if (specialty) where.specialties = { has: specialty };
      else delete where.specialties;
    }

    const subjects = await this.prisma.subject.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
    // Sans tenir compte de la casse, ce que `has` ne sait pas faire sur un tableau.
    const technology = query.technology?.trim().toLowerCase();
    return subjects
      .filter((s) => !technology || s.technologies.some((t) => t.toLowerCase() === technology))
      .map(toView);
  }

  async get(caller: Caller, id: string): Promise<SubjectView> {
    assertUuid(id, UNKNOWN_SUBJECT);
    const subject = await this.prisma.subject.findUnique({ where: { id } });
    if (!subject || !(await this.canSee(caller, subject))) throw notFound(UNKNOWN_SUBJECT);
    return toView(subject);
  }

  /** Historique, pour l'auteur et la scolarité ; du plus ancien au plus récent. */
  async events(caller: Caller, id: string): Promise<SubjectEventView[]> {
    assertUuid(id, UNKNOWN_SUBJECT);
    const subject = await this.prisma.subject.findUnique({
      where: { id },
      include: { events: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] } },
    });
    if (!subject || (!isAdmin(caller) && subject.supervisorId !== caller.personId)) {
      throw notFound(UNKNOWN_SUBJECT);
    }
    return subject.events.map((event) => ({
      id: event.id,
      fromStatus: event.fromStatus,
      toStatus: event.toStatus,
      actorId: event.actorId,
      reason: event.reason,
      createdAt: event.createdAt.toISOString(),
    }));
  }

  /** Places annuelles déjà utilisées par l'enseignant (PFE-03). */
  async quota(caller: Caller): Promise<{ academicYear: string; used: number; limit: number }> {
    const academicYear = this.currentYear();
    const used = await this.countSlots(this.prisma, caller.personId, academicYear);
    return { academicYear, used, limit: YEARLY_LIMIT };
  }

  async create(caller: Caller, body: unknown): Promise<SubjectView> {
    const content = readContent(body);
    assertValid(draftErrors(content));
    return this.prisma.$transaction((tx) => this.insertDraft(tx, caller, content));
  }

  async update(caller: Caller, id: string, body: unknown): Promise<SubjectView> {
    const content = readContent(body);
    assertValid(draftErrors(content));
    return this.prisma.$transaction(async (tx) => {
      const subject = await this.lockOwned(tx, caller, id);
      if (!isEditable(statusOf(subject))) throw statusConflict();
      return toView(
        await tx.subject.update({
          where: { id },
          data: { ...content, updatedAt: this.clock.now() },
        }),
      );
    });
  }

  /** Supprime un brouillon jamais soumis. */
  async remove(caller: Caller, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const subject = await this.lockOwned(tx, caller, id);
      if (statusOf(subject) !== 'draft') throw statusConflict();
      await tx.subject.delete({ where: { id } });
    });
  }

  /**
   * Soumet un sujet complet à la scolarité (PFE-03, PFE-05). Au plus trois sujets engagés par an ;
   * resoumettre un sujet renvoyé garde sa place.
   */
  async submit(caller: Caller, id: string): Promise<SubjectView> {
    return this.prisma.$transaction(async (tx) => {
      // Les soumissions d'un même enseignant passent une à une : deux envois simultanés ne peuvent
      // pas dépasser la limite.
      await acquireLock(tx, `subjects:${caller.personId}`);
      const subject = await this.lockOwned(tx, caller, id);
      if (!canTransition(statusOf(subject), 'submitted')) throw statusConflict();
      assertValid(submissionErrors(contentOf(subject)));
      if (
        statusOf(subject) === 'draft' &&
        (await this.countSlots(tx, caller.personId, subject.academicYear)) >= YEARLY_LIMIT
      ) {
        throw moduleError(
          409,
          'SUBJECT_LIMIT_REACHED',
          `Limite de ${YEARLY_LIMIT} sujets atteinte pour cette année universitaire.`,
        );
      }
      return this.changeStatus(tx, caller, subject, 'submitted', null);
    });
  }

  async startReview(caller: Caller, id: string): Promise<SubjectView> {
    return this.prisma.$transaction(async (tx) => {
      const subject = await this.lock(tx, id);
      if (!canTransition(statusOf(subject), 'in_review')) throw statusConflict();
      return this.changeStatus(tx, caller, subject, 'in_review', null);
    });
  }

  /** Valide, refuse ou renvoie un sujet soumis (PFE-04) ; l'auteur est prévenu. */
  async decide(caller: Caller, id: string, body: unknown): Promise<SubjectView> {
    const { decision, reason } = readDecision(body);
    const { status } = DECISIONS[decision];
    return this.prisma.$transaction(async (tx) => {
      const subject = await this.lock(tx, id);
      const current = statusOf(subject);
      // `closed` → `approved` existe, mais seule l'annulation d'une affectation le déclenche.
      if (current !== 'submitted' && current !== 'in_review') throw statusConflict();
      const view = await this.changeStatus(tx, caller, subject, status, reason);
      const details = { title: subject.title, ...(reason ? { reason } : {}) };
      await recordAudit(tx, {
        actorId: caller.personId,
        action: `subject_${status}`,
        entityType: 'subject',
        entityId: id,
        details,
      });
      await notify(tx, {
        recipientId: subject.supervisorId,
        type: `subject_${status}`,
        params: { ...details, subjectId: id },
        link: `/sujets/${id}`,
      });
      return view;
    });
  }

  /** Copie un de ses sujets d'une année précédente en nouveau brouillon (PFE-06). */
  async reuse(caller: Caller, id: string): Promise<SubjectView> {
    assertUuid(id, UNKNOWN_SUBJECT);
    const source = await this.prisma.subject.findUnique({ where: { id } });
    if (!source || !(await this.canSee(caller, source))) throw notFound(UNKNOWN_SUBJECT);
    if (source.supervisorId !== caller.personId || source.academicYear === this.currentYear()) {
      throw moduleError(
        409,
        'SUBJECT_REUSE_NOT_ALLOWED',
        "Seuls vos propres sujets d'une année précédente peuvent être réutilisés.",
      );
    }
    return this.prisma.$transaction((tx) =>
      this.insertDraft(tx, caller, contentOf(source), source.id),
    );
  }

  private currentYear(): string {
    return academicYearOf(this.clock.now());
  }

  private async insertDraft(
    tx: Tx,
    caller: Caller,
    content: SubjectContent,
    sourceId?: string,
  ): Promise<SubjectView> {
    const subject = await tx.subject.create({
      data: {
        ...content,
        academicYear: this.currentYear(),
        supervisorId: caller.personId,
        sourceId: sourceId ?? null,
      },
    });
    await tx.subjectEvent.create({
      data: { subjectId: subject.id, toStatus: 'draft', actorId: caller.personId },
    });
    return toView(subject);
  }

  /** Un sujet caché répond 404, pas 403 : son existence ne doit pas se deviner. */
  private async canSee(caller: Caller, subject: Subject): Promise<boolean> {
    if (isAdmin(caller) || subject.supervisorId === caller.personId) return true;
    if (!PUBLIC_STATUSES.includes(statusOf(subject))) return false;
    if (isTeacher(caller)) return true;
    if (!isStudent(caller)) return false;
    const specialty = await this.reference.specialtyOf(caller);
    return specialty === null || subject.specialties.includes(specialty);
  }

  private async lock(tx: Tx, id: string): Promise<Subject> {
    assertUuid(id, UNKNOWN_SUBJECT);
    const subject = await lockSubject(tx, id);
    if (!subject) throw notFound(UNKNOWN_SUBJECT);
    return subject;
  }

  private async lockOwned(tx: Tx, caller: Caller, id: string): Promise<Subject> {
    const subject = await this.lock(tx, id);
    if (subject.supervisorId === caller.personId) return subject;
    throw (await this.canSee(caller, subject)) ? forbidden() : notFound(UNKNOWN_SUBJECT);
  }

  private countSlots(db: Tx, supervisorId: string, academicYear: string): Promise<number> {
    return db.subject.count({
      where: { supervisorId, academicYear, status: { in: [...SLOT_STATUSES] } },
    });
  }

  private async changeStatus(
    tx: Tx,
    caller: Caller,
    subject: Subject,
    status: SubjectStatus,
    reason: string | null,
  ): Promise<SubjectView> {
    const now = this.clock.now();
    return toView(
      await setSubjectStatus(tx, { subject, status, actorId: caller.personId, reason, now }),
    );
  }
}
