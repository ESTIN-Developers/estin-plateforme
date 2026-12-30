import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IdentityAuthModule } from '@estin/identity-auth';
import { createTestTokenIssuer, type TestAccountId } from '@estin/identity-auth/testing';
import { configureApp } from '@estin/shell-nest';
import request from 'supertest';
import { MaterielPrismaService } from '../database/materiel-prisma.service.js';
import { DirectoryClient, People } from '../directory/directory.client.js';
import type { LabRole } from '../lab/lab-roles.js';
import { MaterielModule } from '../materiel.module.js';
import { checkResponse } from './contract-check.js';
import { createTestDatabase, type TestDatabase } from './test-database.js';

/** Comptes de test de P1, un par rôle de laboratoire (mêmes adhésions que le jeu de démonstration). */
export const PEOPLE = {
  admin: 'adm-0001',
  team_lead: 'ens-0010',
  permanent: 'ens-0002',
  associate: 'etu-0083',
  guest: 'etu-0055',
} as const satisfies Record<LabRole, TestAccountId>;
export const OUTSIDER = 'etu-0001' satisfies TestAccountId;
export const INACTIVE = 'ens-0018' satisfies TestAccountId;

/** Référentiel en mémoire : résout quelques personnes fictives de P2, sans réseau. */
class FakeDirectory extends DirectoryClient {
  override async resolve(ids: Iterable<string | null>): Promise<People> {
    const known = new Map([
      ['ens-0002', 'Rayan Yahiaoui'],
      ['ens-0010', 'Meriem Lounis'],
      ['etu-0083', 'Karim Ouali'],
    ]);
    return new People(new Map([...known].filter(([id]) => [...ids].includes(id))), true);
  }
}

export interface TestApp {
  app: INestApplication;
  prisma: MaterielPrismaService;
  /** Appel signé pour une personne : `api('ens-0010').post('/equipment').send({…})`. */
  api(personId?: string): Record<'get' | 'post' | 'patch', (path: string) => request.Test>;
  close(): Promise<void>;
}

/** Module servi comme par l'application hôte, avec le vrai guard de P1 et des jetons signés localement. */
export async function createTestApp(url?: string): Promise<TestApp> {
  if (url) process.env['MATERIEL_DATABASE_URL'] = url;
  const tokens = createTestTokenIssuer();
  const moduleRef = await Test.createTestingModule({
    imports: [IdentityAuthModule.forRoot(tokens.moduleOptions), MaterielModule],
  })
    .overrideProvider(DirectoryClient)
    .useClass(FakeDirectory)
    .compile();
  const app = configureApp(moduleRef.createNestApplication({ logger: false }));
  // Un seul serveur pour tous les appels : Supertest en ouvrirait un par requête.
  await app.listen(0, '127.0.0.1');

  const call = (method: 'get' | 'post' | 'patch', personId?: string) => (path: string) => {
    // Chaque réponse de chaque test est comparée au contrat OpenAPI.
    const pending = request(app.getHttpServer())
      [method](`/api/v1/materiel${path}`)
      .expect((response) => checkResponse(method, path, response));
    return personId
      ? pending.set('Authorization', `Bearer ${tokens.tokenFor(personId as TestAccountId)}`)
      : pending;
  };
  return {
    app,
    prisma: app.get(MaterielPrismaService),
    api: (personId) => ({
      get: call('get', personId),
      post: call('post', personId),
      patch: call('patch', personId),
    }),
    close: () => app.close(),
  };
}

export interface LabFixture extends TestApp {
  db: TestDatabase;
  /** Listes de valeurs prêtes à l'emploi. */
  refs: Record<
    'category' | 'otherCategory' | 'location' | 'otherLocation' | 'type' | 'storage',
    string
  >;
}

/** Base jetable, application, un membre par rôle, un membre désactivé et quelques listes de valeurs. */
export async function createLab(): Promise<LabFixture> {
  const db = await createTestDatabase();
  const test = await createTestApp(db.url);
  await test.prisma.member.createMany({
    data: [
      ...Object.entries(PEOPLE).map(([role, personId]) => ({ personId, role: role as LabRole })),
      { personId: INACTIVE, role: 'team_lead', active: false },
    ],
  });
  const value = async (
    kind: 'category' | 'location' | 'component_type' | 'storage',
    label: string,
  ) =>
    (
      await test.prisma.referenceValue.create({
        data: { kind, label, labelKey: label.toLowerCase() },
      })
    ).id;
  const refs = {
    category: await value('category', 'Informatique'),
    otherCategory: await value('category', 'Mesure'),
    location: await value('location', 'Salle 2'),
    otherLocation: await value('location', 'Atelier'),
    type: await value('component_type', 'Carte'),
    storage: await value('storage', 'Armoire A'),
  };
  return {
    ...test,
    db,
    refs,
    async close() {
      await test.close();
      await db.drop();
    },
  };
}
