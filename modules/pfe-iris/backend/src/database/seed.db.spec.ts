import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { StorageService } from '../storage/storage.service.js';
import { PrismaService } from './prisma.service.js';
import { seedDatabase } from './seed.js';

describe('seed de démonstration pfe_iris', () => {
  const prisma = new PrismaService();
  let tempDir = '';

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'pfe-iris-seed-'));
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
    if (tempDir) await rm(tempDir, { recursive: true, force: true });
  });

  it('est idempotent et crée un jeu de données fictives complet avec PDF valides', async () => {
    const storage = new StorageService({ rootDir: tempDir });
    await seedDatabase(prisma, storage);
    await seedDatabase(prisma, storage);

    expect(await prisma.subject.count()).toBe(4);
    expect(await prisma.application.count()).toBe(2);
    expect(await prisma.assignment.count()).toBe(1);
    expect(await prisma.document.count()).toBe(3);
    expect(await prisma.documentVersion.count()).toBe(3);
    expect(await prisma.timeSlot.count()).toBe(2);
    expect(await prisma.teacherEligibility.count()).toBe(3);
    expect(await prisma.defense.count()).toBe(1);
    expect(await prisma.juryMember.count()).toBe(3);
    expect(await prisma.notification.count()).toBe(2);
    expect(await prisma.auditEvent.count()).toBe(1);
  });
});
