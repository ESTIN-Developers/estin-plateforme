import { Controller, Get, Inject, type INestApplication } from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { toActor } from './common/current-actor.js';
import { PfePrismaService } from './database/pfe-prisma.service.js';
import { currentCallerToken } from './referentiel/caller-token.js';
import { ReferentielClient } from './referentiel/referentiel.client.js';
import { createPfeTestApp } from './testing/create-pfe-test-app.js';
import { FakeReferentiel } from './testing/fake-referentiel.js';
import { p1DepartmentId } from './testing/p1-test-accounts.js';

/**
 * Contrôleur propre au test (absent du code de production) : une route réservée aux enseignants,
 * qui reçoit par injection les fournisseurs du module, pour vérifier de bout en bout le guard de P1,
 * `@CurrentUser()` et l'injection de dépendances dans l'application de test.
 */
@Controller('pfe/test-socle')
class SocleProbeController {
  constructor(
    @Inject(ReferentielClient) private readonly referentiel: ReferentielClient,
    @Inject(PfePrismaService) private readonly prisma: PfePrismaService,
  ) {}

  @Roles('teacher')
  @Get('moi')
  async me(@CurrentUser() user: AuthenticatedUser) {
    const people = await this.referentiel.getPeople([user.personId]);
    return {
      actor: toActor(user),
      person: people.get(user.personId) ?? null,
      callerTokenSeen: currentCallerToken() !== undefined,
      // Pas d'instanceof : le client Prisma 7 renvoie un objet étendu, sans le prototype de la classe.
      prismaInjected: typeof this.prisma.$transaction === 'function',
    };
  }
}

describe('API /api/v1/pfe (application de test du module)', () => {
  let app: INestApplication;
  let tokenFor: (personId: string) => string;
  const referentiel = new FakeReferentiel({
    people: [{ id: 'ens-0001', firstName: 'Prénom', lastName: 'Nom', email: null }],
  });

  beforeAll(async () => {
    ({ app, tokenFor } = await createPfeTestApp({
      referentiel,
      controllers: [SocleProbeController],
    }));
  });

  afterAll(async () => {
    await app?.close();
  });

  const get = (path: string, token?: string) => {
    const req = request(app.getHttpServer()).get(`/api/v1/pfe${path}`);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  it('GET /api/v1/pfe/health répond sans jeton ; une route @Roles répond 401 AUTH_TOKEN_MISSING sans jeton', async () => {
    const health = await get('/health');
    expect(health.status).toBe(200);
    expect(health.body).toEqual({ status: 'ok' });

    const guarded = await get('/test-socle/moi');
    expect(guarded.status).toBe(401);
    expect(guarded.body).toEqual({ code: 'AUTH_TOKEN_MISSING', message: expect.any(String) });
  });

  it('un enseignant (ens-0001) passe : @CurrentUser() renseigné, fournisseurs du module injectés', async () => {
    const res = await get('/test-socle/moi', tokenFor('ens-0001'));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      actor: {
        personId: 'ens-0001',
        roles: ['teacher', 'department-head'],
        departmentId: p1DepartmentId('ens-0001'),
      },
      person: { id: 'ens-0001', firstName: 'Prénom', lastName: 'Nom', email: null },
      callerTokenSeen: true,
      prismaInjected: true,
    });
  });

  it('un étudiant reçoit 403 AUTH_FORBIDDEN sur une route réservée aux enseignants', async () => {
    const res = await get('/test-socle/moi', tokenFor('etu-0083'));

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('AUTH_FORBIDDEN');
  });

  it('le référentiel est remplacé par le faux, PfePrismaService est celui du module', async () => {
    const { app: other, prisma, referentiel: fake } = await createPfeTestApp();
    try {
      expect(other.get(ReferentielClient)).toBe(fake);
      expect(fake).toBeInstanceOf(FakeReferentiel);
      // Comparaisons booléennes : en cas d'échec, Vitest ne tente pas d'afficher le client Prisma.
      expect(prisma === other.get(PfePrismaService)).toBe(true);
      expect(typeof prisma.$transaction).toBe('function');
    } finally {
      await other.close();
    }
  });
});
