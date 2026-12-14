import { Controller, Get, Module, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Authenticated,
  CurrentUser,
  IdentityApiModule,
  IdentityAuthModule,
  KeyResolutionError,
  Public,
  Roles,
  type AuthenticatedUser,
} from './index.js';
import { createTestTokenIssuer } from './testing/index.js';

@Controller('demo')
class DemoController {
  @Public()
  @Get('public')
  open() {
    return { ok: true };
  }

  @Get('unannotated')
  forgotten() {
    return { ok: true };
  }

  @Roles('teacher', 'department-head')
  @Get('teachers')
  teachers(@CurrentUser() user: AuthenticatedUser) {
    return { personId: user.personId };
  }

  @Authenticated()
  @Get('any')
  any() {
    return { ok: true };
  }
}

@Roles('administration')
@Controller('admin')
class AdminController {
  @Get()
  list() {
    return { ok: true };
  }

  @Public()
  @Get('health')
  health() {
    return { ok: true };
  }
}

@Module({ controllers: [DemoController, AdminController] })
class DemoModule {}

const tokens = createTestTokenIssuer();

async function createApp(options = tokens.moduleOptions): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [IdentityAuthModule.forRoot(options), IdentityApiModule, DemoModule],
  }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  app.setGlobalPrefix('api/v1');
  await app.init();
  return app;
}

describe('guard global de @estin/identity-auth', () => {
  let app: INestApplication;
  const get = (path: string, token?: string) => {
    const req = request(app.getHttpServer()).get(`/api/v1${path}`);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  beforeAll(async () => {
    app = await createApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('laisse passer une route @Public() sans jeton', async () => {
    const res = await get('/demo/public');
    expect(res.status).toBe(200);
  });

  it('401 AUTH_TOKEN_MISSING sans jeton, au format commun', async () => {
    const res = await get('/demo/teachers');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      code: 'AUTH_TOKEN_MISSING',
      message: expect.any(String),
    });
  });

  it('autorise un rôle listé et expose l’utilisateur courant', async () => {
    const res = await get('/demo/teachers', tokens.tokenFor('ens-0010'));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ personId: 'ens-0010' });
  });

  it('403 AUTH_FORBIDDEN quand aucun rôle ne correspond', async () => {
    const res = await get('/demo/teachers', tokens.tokenFor('etu-0083'));
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('AUTH_FORBIDDEN');
    expect(res.body.detail).toEqual({ requiredRoles: ['teacher', 'department-head'] });
  });

  it('ferme par défaut une route sans annotation, même avec un jeton valide', async () => {
    const res = await get('/demo/unannotated', tokens.tokenFor('adm-0001'));
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('AUTH_FORBIDDEN');
  });

  it('@Authenticated() accepte un compte sans rôle', async () => {
    expect((await get('/demo/any', tokens.tokenFor('tst-0001'))).status).toBe(200);
    expect((await get('/demo/teachers', tokens.tokenFor('tst-0001'))).status).toBe(403);
  });

  it('applique @Roles du contrôleur, et @Public de la méthode prime', async () => {
    expect((await get('/admin', tokens.tokenFor('adm-0001'))).status).toBe(200);
    expect((await get('/admin', tokens.tokenFor('ens-0009'))).status).toBe(403);
    expect((await get('/admin/health')).status).toBe(200);
  });

  it('401 AUTH_TOKEN_EXPIRED pour un jeton expiré', async () => {
    const res = await get(
      '/demo/teachers',
      tokens.tokenFor('ens-0010', {}, { expiresInSeconds: -120 }),
    );
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('AUTH_TOKEN_EXPIRED');
  });

  it.each([
    ['signé par une autre clé', createTestTokenIssuer().tokenFor('ens-0010')],
    ['mauvais émetteur', tokens.tokenFor('ens-0010', { iss: 'http://pirate.test/realms/estin' })],
    ['mauvaise audience', tokens.tokenFor('ens-0010', { aud: 'autre-api' })],
    ['jeton de rafraîchissement', tokens.tokenFor('ens-0010', { typ: 'Refresh' })],
    ['sans person_id', tokens.sign({ roles: ['teacher'] })],
    ['algorithme none', tokens.tokenFor('ens-0010', {}, { header: { alg: 'none' } })],
    ['illisible', 'pas.un.jeton'],
  ])('401 AUTH_TOKEN_INVALID : %s', async (_case, token) => {
    const res = await get('/demo/teachers', token);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('AUTH_TOKEN_INVALID');
  });

  it('refuse un jeton dont la charge utile a été modifiée', async () => {
    const [header, , signature] = tokens.tokenFor('etu-0083').split('.');
    const forged = Buffer.from(
      JSON.stringify({ ...decode(tokens.tokenFor('etu-0083')), roles: ['administration'] }),
    ).toString('base64url');
    const res = await get('/admin', `${header}.${forged}.${signature}`);
    expect(res.status).toBe(401);
  });

  it('ignore les rôles inconnus du contrat', async () => {
    const res = await get(
      '/identity/me',
      tokens.tokenFor('etu-0083', { roles: ['student', 'root'] }),
    );
    expect(res.body.roles).toEqual(['student']);
  });

  it('GET /api/v1/identity/me renvoie le profil du jeton', async () => {
    const res = await get('/identity/me', tokens.tokenFor('ens-0009'));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      personId: 'ens-0009',
      roles: ['teacher', 'department-head'],
      departmentId: 'dep-0002',
      username: 'ens-0009',
      name: 'Idir Saidi',
      email: 'idir.saidi@estin.test',
    });
    expect((await get('/identity/me', tokens.tokenFor('adm-0001'))).body.departmentId).toBeNull();
    expect((await get('/identity/health')).status).toBe(200);
  });
});

describe('Keycloak injoignable', () => {
  it('503 SERVICE_UNAVAILABLE, sans ouvrir la route', async () => {
    const app = await createApp({
      ...tokens.moduleOptions,
      keys: {
        getKey: () => Promise.reject(new KeyResolutionError('Keycloak arrêté')),
      },
    });
    const res = await request(app.getHttpServer())
      .get('/api/v1/demo/teachers')
      .set('Authorization', `Bearer ${tokens.tokenFor('ens-0010')}`);
    expect(res.status).toBe(503);
    expect(res.body.code).toBe('SERVICE_UNAVAILABLE');
    await app.close();
  });
});

function decode(token: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'));
}
