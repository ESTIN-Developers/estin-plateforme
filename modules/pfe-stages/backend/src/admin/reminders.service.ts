import { Injectable } from '@nestjs/common';
import { academicYearOf } from '../common/academic-year.js';
import type { Caller } from '../common/caller.js';
import { Clock } from '../common/clock.js';
import { notFound } from '../common/errors.js';
import { acquireLock } from '../database/locks.js';
import { PrismaService, type Tx } from '../database/prisma.service.js';
import { UPLOADED_TYPES, missingDocuments } from '../documents/pfe-file.js';
import { notify } from '../notifications/notifications.service.js';
import { readFileIds, recipientsOf } from './reminder-rules.js';

export interface ReminderRun {
  /** Dossiers incomplets concernés. */
  files: number;
  /** Une relance par personne et par dossier. */
  sent: number;
  /** Personnes déjà relancées pour ce dossier il y a moins de 24 heures. */
  skipped: number;
}

const QUIET_PERIOD_MS = 24 * 60 * 60 * 1000;
/** Une relance de toute une promotion, ou l'attente de celle qui la précède, dépasse 5 secondes. */
const TIMEOUT_MS = 30_000;

async function filesOf(tx: Tx, academicYear: string, ids: string[] | null) {
  const files = await tx.assignment.findMany({
    where: { status: 'active', subject: { academicYear }, ...(ids ? { id: { in: ids } } : {}) },
    include: { subject: true, ...UPLOADED_TYPES },
    orderBy: [{ studentId: 'asc' }, { id: 'asc' }],
  });
  if (ids && files.length < ids.length) {
    throw notFound("Un de ces dossiers n'existe pas. Actualisez la page ; aucun rappel envoyé.");
  }
  return files;
}

/**
 * Relances des pièces attendues (PFE-23), envoyées à la demande par la scolarité. Ce ne sont pas
 * des décisions : rien n'est écrit au journal d'audit.
 */
@Injectable()
export class RemindersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  async send(caller: Caller, body: unknown): Promise<ReminderRun> {
    const ids = readFileIds(body);
    return this.prisma.$transaction(
      async (tx) => {
        // Les envois passent un à un : le second voit les relances du premier et les saute.
        await acquireLock(tx, 'reminders');
        const now = this.clock.now();
        const files = await filesOf(tx, academicYearOf(now), ids);
        const incomplete = files
          .map((file) => ({ file, missing: missingDocuments(file.documents) }))
          .filter(({ missing }) => missing.length > 0);

        const recent = await tx.reminder.findMany({
          where: {
            assignmentId: { in: incomplete.map(({ file }) => file.id) },
            sentAt: { gt: new Date(now.getTime() - QUIET_PERIOD_MS) },
          },
          select: { assignmentId: true, recipientId: true },
        });
        const reminded = new Set(recent.map((r) => `${r.assignmentId} ${r.recipientId}`));

        const run = { files: incomplete.length, sent: 0, skipped: 0 };
        for (const { file, missing } of incomplete) {
          const { studentId, subject } = file;
          for (const recipient of recipientsOf(studentId, subject.supervisorId, missing)) {
            const { recipientId, documents } = recipient;
            if (reminded.has(`${file.id} ${recipientId}`)) {
              run.skipped++;
              continue;
            }
            await tx.reminder.create({
              data: {
                assignmentId: file.id,
                recipientId,
                documents,
                sentBy: caller.personId,
                sentAt: now,
              },
            });
            await notify(tx, {
              recipientId,
              type: 'documents_expected',
              params: {
                subjectId: subject.id,
                title: subject.title,
                assignmentId: file.id,
                studentId,
                documents: documents.join(','),
              },
              link: `/dossiers/${file.id}`,
            });
            run.sent++;
          }
        }
        return run;
      },
      { timeout: TIMEOUT_MS },
    );
  }
}
