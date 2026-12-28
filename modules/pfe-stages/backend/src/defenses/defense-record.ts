import { recordAudit, type AuditAction } from '../audit/audit.js';
import { assertUuid, notFound } from '../common/errors.js';
import type { Tx } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { seatsOf, type Booking } from './conflict-rules.js';
import { presidentFirst, type DefenseStatus, type Examiner } from './defense-rules.js';
import { toSlotView, type SlotContent, type SlotView, type TimeRange } from './slot-rules.js';

export const UNKNOWN_DEFENSE = "Cette soutenance n'existe pas.";

/** Verrou commun à tout changement du planning, à prendre avant tous les autres. */
export const PLANNING_LOCK = 'defense-planning';

export const DEFENSE_INCLUDE = {
  slot: true,
  examiners: true,
  assignment: { include: { subject: true } },
  reports: { orderBy: { version: 'desc' }, take: 1 },
} as const satisfies Prisma.DefenseInclude;

export type DefenseRow = Prisma.DefenseGetPayload<{ include: typeof DEFENSE_INCLUDE }>;

/** Ce que le journal, les convocations et le planning disent d'une soutenance. */
export interface DefenseFacts {
  id: string;
  assignmentId: string;
  studentId: string;
  supervisorId: string;
  subjectId: string;
  title: string;
  /** Le président d'abord. */
  examiners: Examiner[];
}

export interface LatestReport {
  id: string;
  version: number;
  fileName: string;
  size: number;
  sha256: string;
  uploadedBy: string;
  createdAt: string;
}

export interface DefenseView extends Omit<DefenseFacts, 'title'> {
  subjectTitle: string;
  academicYear: string;
  status: DefenseStatus;
  slot: SlotView;
  scheduledBy: string;
  heldAt: string | null;
  archivedAt: string | null;
  report: LatestReport | null;
  createdAt: string;
  updatedAt: string;
}

export function factsOf(row: DefenseRow): DefenseFacts {
  const { subject, studentId } = row.assignment;
  return {
    id: row.id,
    assignmentId: row.assignmentId,
    studentId,
    supervisorId: subject.supervisorId,
    subjectId: subject.id,
    title: subject.title,
    examiners: presidentFirst(
      row.examiners.map(({ teacherId, role }) => ({ teacherId, role: role as Examiner['role'] })),
    ),
  };
}

export const bookingOf = (row: DefenseRow): Booking => ({
  defenseId: row.id,
  roomId: row.slot.roomId,
  startsAt: row.slot.startsAt,
  endsAt: row.slot.endsAt,
  seats: seatsOf(factsOf(row)),
});

export function toDefenseView(row: DefenseRow): DefenseView {
  const { title, ...facts } = factsOf(row);
  const report = row.reports[0];
  return {
    ...facts,
    subjectTitle: title,
    academicYear: row.assignment.subject.academicYear,
    status: row.status as DefenseStatus,
    slot: toSlotView(row.slot, row.id),
    scheduledBy: row.scheduledBy,
    heldAt: row.heldAt?.toISOString() ?? null,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    report: report
      ? {
          id: report.id,
          version: report.version,
          fileName: report.fileName,
          size: report.size,
          sha256: report.sha256,
          uploadedBy: report.uploadedBy,
          createdAt: report.createdAt.toISOString(),
        }
      : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const overlappingSlots = ({ startsAt, endsAt }: TimeRange) =>
  ({ startsAt: { lt: endsAt }, endsAt: { gt: startsAt } }) satisfies Prisma.DefenseSlotWhereInput;

export async function findDefense(db: Tx, id: string): Promise<DefenseRow> {
  assertUuid(id, UNKNOWN_DEFENSE);
  const row = await db.defense.findUnique({ where: { id }, include: DEFENSE_INCLUDE });
  if (!row) throw notFound(UNKNOWN_DEFENSE);
  return row;
}

/** Verrouille une soutenance jusqu'à la fin de la transaction, puis la relit. */
export async function lockDefense(tx: Tx, id: string): Promise<DefenseRow> {
  assertUuid(id, UNKNOWN_DEFENSE);
  await tx.$executeRaw`SELECT 1 FROM pfe_stages.defenses WHERE id = ${id}::uuid FOR UPDATE`;
  return findDefense(tx, id);
}

export function auditDefense(
  tx: Tx,
  actorId: string,
  action: AuditAction,
  facts: DefenseFacts,
  slot: SlotContent,
): Promise<void> {
  const jury = [...facts.examiners.map((examiner) => examiner.teacherId), facts.supervisorId];
  return recordAudit(tx, {
    actorId,
    action,
    entityType: 'defense',
    entityId: facts.id,
    details: {
      assignmentId: facts.assignmentId,
      studentId: facts.studentId,
      title: facts.title,
      startsAt: slot.startsAt.toISOString(),
      roomId: slot.roomId,
      jury: jury.join(','),
    },
  });
}
