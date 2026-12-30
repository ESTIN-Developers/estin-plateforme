import { StorageService } from '../storage/storage.service.js';
import type { PrismaService } from './prisma.service.js';

const DEMO_YEAR = 'au-2026-2027';

// Identifiants UUID déterministes pour garantir un seed 100 % idempotent.
const IDS = {
  subjectDraft: '10000000-0000-4000-8000-000000000001',
  subjectSubmitted: '10000000-0000-4000-8000-000000000002',
  subjectValidated: '10000000-0000-4000-8000-000000000003',
  subjectToRevise: '10000000-0000-4000-8000-000000000004',
  appAccepted: '20000000-0000-4000-8000-000000000001',
  appPending: '20000000-0000-4000-8000-000000000002',
  assignmentActive: '30000000-0000-4000-8000-000000000001',
  slotMorning: '40000000-0000-4000-8000-000000000001',
  slotAfternoon: '40000000-0000-4000-8000-000000000002',
  unavailability: '41000000-0000-4000-8000-000000000001',
  defenseScheduled: '50000000-0000-4000-8000-000000000001',
  notificationStudent: '60000000-0000-4000-8000-000000000001',
  notificationTeacher: '60000000-0000-4000-8000-000000000002',
  eventSubmitted: '70000000-0000-4000-8000-000000000001',
  eventValidated: '70000000-0000-4000-8000-000000000002',
  auditSeed: '80000000-0000-4000-8000-000000000001',
} as const;

function demoPdf(label: string): Buffer {
  return Buffer.from(`%PDF-1.4\n% Fichier fictif de démonstration PFE IRIS — ${label}\n%%EOF\n`);
}

/**
 * Peuple le schéma `pfe_iris` avec un jeu de données fictives aligné sur les identifiants
 * core-data (`au-2026-2027`, `ens-*`, `etu-*`, `sal-*`). Totalement idempotent.
 */
export async function seedDatabase(
  prisma: PrismaService,
  storage: StorageService = new StorageService(),
): Promise<void> {
  await prisma.subject.createMany({
    data: [
      {
        id: IDS.subjectDraft,
        title: 'Assistant documentaire hors ligne',
        description:
          'Conception d’un prototype de recherche documentaire interne sans réseau externe.',
        problem: 'Faciliter la recherche dans les rapports techniques de l’école.',
        objectives: 'Indexer et interroger des documents PDF fictifs.',
        expectedResults: 'Application web légère et évaluation de pertinence.',
        technologies: ['TypeScript', 'PostgreSQL'],
        domain: 'Génie logiciel',
        capacity: 2,
        status: 'draft',
        supervisorId: 'ens-0009',
        academicYearId: DEMO_YEAR,
      },
      {
        id: IDS.subjectSubmitted,
        title: 'Analyse de trafic réseau pédagogique',
        description: 'Détection d’anomalies sur un jeu de données réseau entièrement synthétique.',
        problem: 'Repérer les motifs inhabituels sans faux positifs excessifs.',
        objectives: 'Comparer deux modèles supervisés simples.',
        expectedResults: 'Notebook d’évaluation et rapport méthodologique.',
        technologies: ['Python', 'Scikit-learn'],
        domain: 'Cybersécurité',
        capacity: 2,
        status: 'submitted',
        supervisorId: 'ens-0010',
        academicYearId: DEMO_YEAR,
      },
      {
        id: IDS.subjectValidated,
        title: 'Détection d’anomalies réseau avancée',
        description: 'Plateforme de supervision et d’évaluation sur trafic fictif ESTIN.',
        problem: 'Améliorer la précision de détection en temps réel.',
        objectives: 'Déployer une API d’analyse et un tableau de bord clair.',
        expectedResults: 'Prototype complet, mémoire final et jeu d’essais.',
        technologies: ['NestJS', 'React', 'PostgreSQL'],
        domain: 'Intelligence artificielle',
        prerequisites: 'Bases en réseaux et apprentissage automatique.',
        capacity: 2,
        status: 'validated',
        supervisorId: 'ens-0009',
        academicYearId: DEMO_YEAR,
      },
      {
        id: IDS.subjectToRevise,
        title: 'Planification semi-automatique de salles',
        description: 'Outil d’aide à la répartition horaire des créneaux de soutenance.',
        problem: 'Réduire les conflits manuels lors des sessions de juin.',
        objectives: 'Proposer des créneaux valides à partir de contraintes simples.',
        expectedResults: 'Module de suggestion et rapport comparatif.',
        technologies: ['TypeScript', 'OR-Tools'],
        domain: 'Optimisation',
        capacity: null,
        status: 'to_revise',
        supervisorId: 'ens-0001',
        academicYearId: DEMO_YEAR,
      },
    ],
    skipDuplicates: true,
  });

  await prisma.subjectEvent.createMany({
    data: [
      {
        id: IDS.eventSubmitted,
        subjectId: IDS.subjectValidated,
        fromStatus: 'draft',
        toStatus: 'submitted',
        actorId: 'ens-0009',
        comment: 'Soumission initiale pour validation.',
      },
      {
        id: IDS.eventValidated,
        subjectId: IDS.subjectValidated,
        fromStatus: 'submitted',
        toStatus: 'validated',
        actorId: 'adm-0001',
        comment: 'Sujet validé et ouvert aux candidatures.',
      },
    ],
    skipDuplicates: true,
  });

  await prisma.application.createMany({
    data: [
      {
        id: IDS.appAccepted,
        subjectId: IDS.subjectValidated,
        studentId: 'etu-0083',
        motivation:
          'Forte motivation pour la détection d’anomalies et le développement full-stack.',
        status: 'accepted',
        decidedBy: 'ens-0009',
        decidedAt: new Date('2026-12-10T10:00:00Z'),
      },
      {
        id: IDS.appPending,
        subjectId: IDS.subjectValidated,
        studentId: 'etu-0084',
        motivation: 'Intéressé par les architectures distribuées et l’analyse de journaux.',
        status: 'pending',
      },
    ],
    skipDuplicates: true,
  });

  await prisma.assignment.createMany({
    data: [
      {
        id: IDS.assignmentActive,
        subjectId: IDS.subjectValidated,
        studentId: 'etu-0083',
        supervisorId: 'ens-0009',
        academicYearId: DEMO_YEAR,
        status: 'active',
      },
    ],
    skipDuplicates: true,
  });

  for (const docSpec of [
    { type: 'authorization', fileName: 'autorisation-etu-0083.pdf', uploadedBy: 'ens-0009' },
    { type: 'thesis', fileName: 'memoire-etu-0083.pdf', uploadedBy: 'etu-0083' },
    { type: 'plagiarism_report', fileName: 'plagiat-etu-0083.pdf', uploadedBy: 'etu-0083' },
  ] as const) {
    const doc = await prisma.document.upsert({
      where: {
        assignmentId_type: { assignmentId: IDS.assignmentActive, type: docSpec.type },
      },
      update: {},
      create: { assignmentId: IDS.assignmentActive, type: docSpec.type },
    });

    const existingVersion = await prisma.documentVersion.findFirst({
      where: { documentId: doc.id },
      select: { id: true },
    });
    if (!existingVersion) {
      const stored = await storage.savePdf(demoPdf(docSpec.type), docSpec.fileName);
      await prisma.documentVersion.create({
        data: {
          documentId: doc.id,
          version: 1,
          fileName: stored.fileName,
          storageKey: stored.storageKey,
          sizeBytes: stored.sizeBytes,
          sha256: stored.sha256,
          uploadedBy: docSpec.uploadedBy,
        },
      });
    }
  }

  await prisma.timeSlot.createMany({
    data: [
      {
        id: IDS.slotMorning,
        label: 'Matin — Session 1',
        startsAt: new Date('2027-06-20T08:00:00Z'),
        endsAt: new Date('2027-06-20T10:00:00Z'),
        active: true,
      },
      {
        id: IDS.slotAfternoon,
        label: 'Après-midi — Session 2',
        startsAt: new Date('2027-06-20T13:00:00Z'),
        endsAt: new Date('2027-06-20T15:00:00Z'),
        active: true,
      },
    ],
    skipDuplicates: true,
  });

  await prisma.teacherEligibility.createMany({
    data: [
      { teacherId: 'ens-0001', eligible: true },
      { teacherId: 'ens-0009', eligible: true },
      { teacherId: 'ens-0010', eligible: true },
    ],
    skipDuplicates: true,
  });

  await prisma.teacherUnavailability.createMany({
    data: [
      {
        id: IDS.unavailability,
        teacherId: 'ens-0010',
        startsAt: new Date('2027-06-21T08:00:00Z'),
        endsAt: new Date('2027-06-21T12:00:00Z'),
        reason: 'Mission d’évaluation externe',
      },
    ],
    skipDuplicates: true,
  });

  const existingDefense = await prisma.defense.findUnique({
    where: { id: IDS.defenseScheduled },
    select: { id: true },
  });
  if (!existingDefense) {
    await prisma.defense.create({
      data: {
        id: IDS.defenseScheduled,
        assignmentId: IDS.assignmentActive,
        roomId: 'sal-c101',
        startsAt: new Date('2027-06-20T08:30:00Z'),
        endsAt: new Date('2027-06-20T09:30:00Z'),
        status: 'scheduled',
        jury: {
          create: [
            { teacherId: 'ens-0001', isPresident: true },
            { teacherId: 'ens-0009', isPresident: false },
            { teacherId: 'ens-0010', isPresident: false },
          ],
        },
      },
    });
  }

  await prisma.notification.createMany({
    data: [
      {
        id: IDS.notificationStudent,
        recipientId: 'etu-0083',
        type: 'defense.scheduled',
        message: 'Votre soutenance PFE est programmée le 20/06/2027 en salle sal-c101.',
        link: `/pfe-iris/soutenances/${IDS.defenseScheduled}`,
      },
      {
        id: IDS.notificationTeacher,
        recipientId: 'ens-0009',
        type: 'subject.decided',
        message: 'Votre sujet « Détection d’anomalies réseau avancée » a été validé.',
        link: `/pfe-iris/sujets/${IDS.subjectValidated}`,
      },
    ],
    skipDuplicates: true,
  });

  await prisma.auditEvent.createMany({
    data: [
      {
        id: IDS.auditSeed,
        actorId: 'adm-0001',
        action: 'seed.demo',
        entity: 'module',
        entityId: 'pfe-iris',
        details: { academicYearId: DEMO_YEAR },
      },
    ],
    skipDuplicates: true,
  });
}
