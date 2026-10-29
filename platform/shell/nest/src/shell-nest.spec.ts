import { Controller, Get, Module, NotFoundException, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ApiException, Public, Roles } from './index.js';
import { createModuleTestApp } from './testing/index.js';

@Controller('demo')
class DemoController {
  @Public()
  @Get('public')
  ouvert() {
    return { ok: true };
  }

  @Get('sans-annotation')
  oublie() {
    return { ok: true };
  }

  @Roles('teacher')
  @Get('enseignants')
  enseignants() {
    return { ok: true };
  }

  @Public()
  @Get('conflit')
  conflit() {
    throw new ApiException(409, 'DEMO_ALREADY_EXISTS', 'Cet élément existe déjà.', { id: 'x-1' });
  }

  @Public()
  @Get('introuvable')
  introuvable() {
    throw new NotFoundException();
  }

  @Public()
  @Get('panne')
  panne() {
    throw new Error('mot de passe de la base : secret');
  }
}

@Module({ controllers: [DemoController] })
class DemoModule {}

describe('socle NestJS de la coque', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createModuleTestApp(DemoModule);
  });

  afterAll(async () => {
    await app.close();
  });

  it('sert les routes sous /api/v1 et renvoie X-Request-Id', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/demo/public')
      .set('X-Request-Id', 'req-12345678');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(res.headers['x-request-id']).toBe('req-12345678');
  });

  it('ferme par défaut une route sans annotation', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/demo/sans-annotation');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('AUTH_TOKEN_MISSING');
  });

  it('refuse une route @Roles tant que la vérification des jetons n’est pas branchée', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/demo/enseignants')
      .set('Authorization', 'Bearer faux.jeton.test');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('AUTH_TOKEN_INVALID');
  });

  it('renvoie une ApiException telle quelle', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/demo/conflit');
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      code: 'DEMO_ALREADY_EXISTS',
      message: 'Cet élément existe déjà.',
      detail: { id: 'x-1' },
    });
  });

  it('traduit une HttpException NestJS vers le catalogue', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/demo/introuvable');
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('RESOURCE_NOT_FOUND');
  });

  it('signale une route inconnue par ROUTE_NOT_FOUND', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/inexistant?x=1');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      code: 'ROUTE_NOT_FOUND',
      message: "Cette adresse d'API n'existe pas.",
      detail: { method: 'GET', path: '/api/v1/inexistant' },
    });
  });

  it.each(['/api/v2/demo', '/autre', '/api'])(
    'répond au format commun hors du préfixe /api/v1 (%s)',
    async (path) => {
      const res = await request(app.getHttpServer()).get(path);
      expect(res.status).toBe(404);
      expect(res.headers['content-type']).toMatch(/application\/json/);
      expect(res.body.code).toBe('ROUTE_NOT_FOUND');
    },
  );

  it('masque une erreur imprévue derrière INTERNAL_ERROR', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/demo/panne');
    expect(res.status).toBe(500);
    expect(res.body.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(res.body)).not.toContain('secret');
    expect(res.body.detail.requestId).toBe(res.headers['x-request-id']);
  });

  it('refuse @Roles() sans rôle', () => {
    expect(() => (Roles as (...r: string[]) => unknown)()).toThrow();
  });
});
