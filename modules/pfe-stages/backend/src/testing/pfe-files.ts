import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type request from 'supertest';
import { STUDENT, TEACHER, type TestApp, type TestPerson } from './test-app.js';

export const PDF: Buffer = Buffer.from('%PDF-1.7\n%contenu fictif\n');

/** Dossier de stockage jetable ; à créer avant l'application, qui lit la variable au démarrage. */
export async function createTemporaryStorage() {
  const directory = await mkdtemp(join(tmpdir(), 'pfe-stages-'));
  process.env['PFE_STAGES_STORAGE_DIR'] = directory;
  return {
    files: () => readdir(directory).catch(() => []),
    async empty(): Promise<void> {
      await rm(directory, { recursive: true, force: true });
    },
    async remove(): Promise<void> {
      delete process.env['PFE_STAGES_STORAGE_DIR'];
      await rm(directory, { recursive: true, force: true });
    },
  };
}

export function uploadPdf(
  test: TestApp,
  person: TestPerson | undefined,
  path: string,
  content: Buffer = PDF,
  fileName = 'mémoire.pdf',
): request.Test {
  return test.request(person, 'post', path).attach('file', content, fileName);
}

/** Télécharge en gardant les octets tels quels. */
export function download(test: TestApp, person: TestPerson, path: string): request.Test {
  return test
    .request(person, 'get', path)
    .buffer(true)
    .parse((response, done) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('end', () => done(null, Buffer.concat(chunks)));
    });
}

/** Affectation active d'un étudiant à un sujet validé. */
export async function seedAssignment(
  test: TestApp,
  { student = STUDENT, supervisor = TEACHER, academicYear = '2026-2027' } = {},
): Promise<string> {
  const assignment = await test.prisma.assignment.create({
    data: {
      studentId: student.id,
      assignedBy: supervisor.id,
      subject: {
        create: {
          title: 'Plateforme de gestion des PFE',
          description: 'Concevoir une plateforme web pour tout le cycle de vie des PFE.',
          status: 'approved',
          academicYear,
          supervisorId: supervisor.id,
        },
      },
    },
  });
  return assignment.id;
}

interface Jury {
  status?: 'scheduled' | 'held' | 'report_submitted' | 'archived';
  president: TestPerson;
  member: TestPerson;
}

/** Soutenance déjà programmée, dans une salle à elle. */
export async function seedDefense(
  db: Pick<TestApp['prisma'], 'defense'>,
  assignmentId: string,
  { status = 'scheduled', president, member }: Jury,
): Promise<string> {
  const startsAt = new Date('2027-06-20T08:00:00Z');
  const defense = await db.defense.create({
    data: {
      assignment: { connect: { id: assignmentId } },
      status,
      scheduledBy: 'adm-0001',
      heldAt: status === 'scheduled' ? null : startsAt,
      archivedAt: status === 'archived' ? startsAt : null,
      slot: {
        create: {
          roomId: `sal-${assignmentId.slice(0, 8)}`,
          startsAt,
          endsAt: new Date('2027-06-20T09:30:00Z'),
          createdBy: 'adm-0001',
        },
      },
      examiners: {
        create: [
          { teacherId: president.id, role: 'president' },
          { teacherId: member.id, role: 'member' },
        ],
      },
    },
  });
  return defense.id;
}
