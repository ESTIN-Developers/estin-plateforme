import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { parse as parseYaml } from 'yaml';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { IdentityAuthModule } from '@estin/identity-auth';
import { createTestTokenIssuer } from '@estin/identity-auth/testing';
import { ApiExceptionFilter } from '@estin/shell-nest';
import { LitanModule } from './litan.module.js';
import { LitanPrismaService } from './database/litan-prisma.service.js';
import { DashboardService } from './dashboard/dashboard.service.js';

describe('LitanModule (contrôleurs, garde P1 et contrat OpenAPI)', () => {
  let app: INestApplication;
  const tokens = createTestTokenIssuer();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [IdentityAuthModule.forRoot(tokens.moduleOptions), LitanModule],
    })
      .overrideProvider(LitanPrismaService)
      .useValue({
        labMember: { findUnique: vi.fn().mockResolvedValue(null) },
        team: { findFirst: vi.fn().mockResolvedValue(null) },
        $connect: vi.fn().mockResolvedValue(undefined),
        $disconnect: vi.fn().mockResolvedValue(undefined),
      })
      .overrideProvider(DashboardService)
      .useValue({
        getSummary: vi.fn().mockResolvedValue({
          actor: { personId: 'adm-0001', litanRole: 'ADMIN', teamId: null },
          equipment: { total: 3, byStatus: { AVAILABLE: 1, LOANED: 1, ASSIGNED: 1 } },
          loans: { active: 1, pending: 0, overdue: 0 },
          components: { total: 2, lowStock: 1 },
          maintenance: { openInterventions: 0, duePlans: 0 },
          requests: { open: 1 },
        }),
      })
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('expose GET /api/v1/litan/health en public', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/litan/health').expect(200);
    expect(res.body).toEqual({ status: 'ok', module: 'litan' });
  });

  it('refuse GET /api/v1/litan/dashboard sans jeton (401)', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/litan/dashboard').expect(401);
    expect(res.body.code).toBe('AUTH_TOKEN_MISSING');
  });

  it('autorise GET /api/v1/litan/dashboard avec un jeton valide P1', async () => {
    const token = tokens.tokenFor('adm-0001');
    const res = await request(app.getHttpServer())
      .get('/api/v1/litan/dashboard')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(res.body.equipment.total).toBe(3);
  });

  it('refuse GET /api/v1/litan/audit à un étudiant (403)', async () => {
    const token = tokens.tokenFor('etu-0083');
    const res = await request(app.getHttpServer())
      .get('/api/v1/litan/audit')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
    expect(res.body.code).toBe('AUTH_FORBIDDEN');
  });

  it('décrit toutes les opérations dans contracts/openapi.yaml avec x-roles', () => {
    const raw = readFileSync(resolve(import.meta.dirname, '../../contracts/openapi.yaml'), 'utf8');
    const doc = parseYaml(raw) as {
      paths: Record<string, Record<string, { operationId?: string; 'x-roles'?: unknown }>>;
    };
    const paths = Object.entries(doc.paths);
    expect(paths.length).toBeGreaterThanOrEqual(25);
    for (const [path, ops] of paths) {
      expect(path.startsWith('/api/v1/litan/')).toBe(true);
      for (const op of Object.values(ops)) {
        expect(typeof op.operationId).toBe('string');
        expect(Array.isArray(op['x-roles'])).toBe(true);
      }
    }
  });
});
