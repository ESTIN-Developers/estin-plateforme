import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from './audit.service.js';

describe('AuditService', () => {
  const prisma = new PrismaService();
  const audit = new AuditService(prisma);

  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE pfe_iris.audit_events CASCADE');
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('enregistre un événement d’audit immuable dans pfe_iris.audit_events', async () => {
    await audit.record({
      actorId: 'adm-0001',
      action: 'defense.cancelled',
      entity: 'defense',
      entityId: '00000000-0000-4000-8000-000000000001',
      details: { reason: 'Salle indisponible' },
    });

    const events = await prisma.auditEvent.findMany();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      actorId: 'adm-0001',
      action: 'defense.cancelled',
      entity: 'defense',
      details: { reason: 'Salle indisponible' },
    });
  });
});
