import type { PrismaService } from '../prisma/prisma.service.js';

/**
 * Identifiant de l'année universitaire en cours (`status = current`).
 *
 * Le contrat impose cette année par défaut pour `GET /students` et `GET /cohorts`, sauf quand la
 * requête est déjà portée par `ids`, `cohortId` ou `groupId`. Une seule année en cours est admise ;
 * si la base n'en contient aucune, le service ne peut pas répondre correctement : erreur explicite.
 */
export async function currentAcademicYearId(prisma: PrismaService): Promise<string> {
  const year = await prisma.academicYear.findFirst({
    where: { status: 'current' },
    select: { id: true },
    orderBy: { startDate: 'desc' },
  });
  if (year === null) {
    throw new Error(
      'Aucune année universitaire avec status=current : exécuter le seed (pnpm db:setup).',
    );
  }
  return year.id;
}
