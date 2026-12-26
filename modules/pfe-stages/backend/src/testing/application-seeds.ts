// Données des tests de candidatures et d'affectations, écrites directement en base.
import type { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { TEACHER, type TestPerson } from './test-app.js';

export const MOTIVATION = 'Ce sujet correspond exactement à mon projet professionnel.';
export const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

export const student = (n: number): TestPerson => ({
  id: `etu-${String(n).padStart(4, '0')}`,
  roles: ['student'],
});

/** Sujet validé de l'année de l'horloge de test, encadré par TEACHER, sauf précision. */
export function seedSubject(
  prisma: PrismaService,
  data: Partial<Prisma.SubjectUncheckedCreateInput> = {},
) {
  return prisma.subject.create({
    data: {
      title: 'Plateforme de gestion des PFE',
      description: 'Concevoir une plateforme web qui couvre tout le cycle de vie des PFE.',
      academicYear: '2026-2027',
      status: 'approved',
      supervisorId: TEACHER.id,
      specialties: ['ai_data_science', 'cybersecurity'],
      ...data,
    },
  });
}

export function seedApplication(
  prisma: PrismaService,
  subjectId: string,
  studentId: string,
  data: Partial<Prisma.ApplicationUncheckedCreateInput> = {},
) {
  return prisma.application.create({
    data: { subjectId, studentId, motivation: MOTIVATION, ...data },
  });
}
