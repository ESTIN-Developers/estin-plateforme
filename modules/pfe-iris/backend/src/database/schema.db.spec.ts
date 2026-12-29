import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from './prisma.service.js';

describe('schéma PostgreSQL pfe_iris', () => {
  const prisma = new PrismaService();

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(`
      TRUNCATE TABLE
        pfe_iris.defense_report_versions,
        pfe_iris.jury_members,
        pfe_iris.defenses,
        pfe_iris.document_versions,
        pfe_iris.documents,
        pfe_iris.assignments,
        pfe_iris.applications,
        pfe_iris.subject_events,
        pfe_iris.subjects,
        pfe_iris.time_slots,
        pfe_iris.teacher_eligibility,
        pfe_iris.teacher_unavailability,
        pfe_iris.notifications,
        pfe_iris.audit_events
      CASCADE
    `);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function createSubject(capacity: number | null = 2) {
    return prisma.subject.create({
      data: {
        title: 'Détection d’anomalies réseau',
        description: 'Étude et prototype de détection d’anomalies sur trafic fictif.',
        problem: 'Identifier les comportements suspects sans faux positifs excessifs.',
        objectives: 'Concevoir, entraîner et évaluer un modèle supervisé.',
        expectedResults: 'Prototype fonctionnel et rapport d’évaluation.',
        domain: 'Cybersécurité',
        capacity,
        supervisorId: 'ens-0001',
        academicYearId: 'au-2026-2027',
      },
    });
  }

  it('autorise capacity null et refuse une capacité hors 1..3', async () => {
    const emptyCap = await createSubject(null);
    expect(emptyCap.capacity).toBeNull();

    await expect(createSubject(4)).rejects.toThrow();
    await expect(createSubject(0)).rejects.toThrow();
  });

  it('autorise de recandidater après retrait, mais interdit deux candidatures actives', async () => {
    const subject = await createSubject();
    await prisma.application.create({
      data: {
        subjectId: subject.id,
        studentId: 'etu-0001',
        motivation: 'Motivation initiale suffisamment longue.',
        status: 'withdrawn',
      },
    });

    const pending = await prisma.application.create({
      data: {
        subjectId: subject.id,
        studentId: 'etu-0001',
        motivation: 'Nouvelle candidature après retrait.',
        status: 'pending',
      },
    });
    expect(pending.status).toBe('pending');

    await expect(
      prisma.application.create({
        data: {
          subjectId: subject.id,
          studentId: 'etu-0001',
          motivation: 'Doublon interdit en attente ou acceptée.',
          status: 'accepted',
        },
      }),
    ).rejects.toThrow();
  });

  it('garantit une seule affectation active par étudiant et année', async () => {
    const s1 = await createSubject();
    const s2 = await createSubject();

    await prisma.assignment.create({
      data: {
        subjectId: s1.id,
        studentId: 'etu-0001',
        supervisorId: 'ens-0001',
        academicYearId: 'au-2026-2027',
        status: 'cancelled',
        cancelledReason: 'Annulation de test',
      },
    });

    const active = await prisma.assignment.create({
      data: {
        subjectId: s1.id,
        studentId: 'etu-0001',
        supervisorId: 'ens-0001',
        academicYearId: 'au-2026-2027',
        status: 'active',
      },
    });
    expect(active.status).toBe('active');

    await expect(
      prisma.assignment.create({
        data: {
          subjectId: s2.id,
          studentId: 'etu-0001',
          supervisorId: 'ens-0001',
          academicYearId: 'au-2026-2027',
          status: 'active',
        },
      }),
    ).rejects.toThrow();
  });

  it('permet une nouvelle soutenance après annulation, pas deux non annulées', async () => {
    const subject = await createSubject();
    const assignment = await prisma.assignment.create({
      data: {
        subjectId: subject.id,
        studentId: 'etu-0001',
        supervisorId: 'ens-0001',
        academicYearId: 'au-2026-2027',
      },
    });

    await prisma.defense.create({
      data: {
        assignmentId: assignment.id,
        roomId: 'sal-c101',
        startsAt: new Date('2027-06-15T09:00:00Z'),
        endsAt: new Date('2027-06-15T10:00:00Z'),
        status: 'cancelled',
        cancelledReason: 'Salle indisponible',
      },
    });

    const scheduled = await prisma.defense.create({
      data: {
        assignmentId: assignment.id,
        roomId: 'sal-c102',
        startsAt: new Date('2027-06-16T09:00:00Z'),
        endsAt: new Date('2027-06-16T10:00:00Z'),
        status: 'scheduled',
      },
    });
    expect(scheduled.status).toBe('scheduled');

    await expect(
      prisma.defense.create({
        data: {
          assignmentId: assignment.id,
          roomId: 'sal-c103',
          startsAt: new Date('2027-06-17T09:00:00Z'),
          endsAt: new Date('2027-06-17T10:00:00Z'),
          status: 'held',
        },
      }),
    ).rejects.toThrow();
  });

  it('refuse un créneau inversé et fixe éligibilité jury à false par défaut', async () => {
    await expect(
      prisma.timeSlot.create({
        data: {
          label: 'Créneau invalide',
          startsAt: new Date('2027-06-15T11:00:00Z'),
          endsAt: new Date('2027-06-15T10:00:00Z'),
        },
      }),
    ).rejects.toThrow();

    const eligibility = await prisma.teacherEligibility.create({
      data: { teacherId: 'ens-0002' },
    });
    expect(eligibility.eligible).toBe(false);
  });
});
