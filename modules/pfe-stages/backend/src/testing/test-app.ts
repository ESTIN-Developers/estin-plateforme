import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IdentityAuthModule } from '@estin/identity-auth';
import { createTestTokenIssuer } from '@estin/identity-auth/testing';
import { configureApp } from '@estin/shell-nest';
import request from 'supertest';
import { Clock } from '../common/clock.js';
import { PrismaService } from '../database/prisma.service.js';
import { PfeStagesModule } from '../pfe-stages.module.js';
import { ReferenceData } from '../reference/reference-data.js';
import { FakeReferenceData } from './fake-reference-data.js';

/** Personne fictive des tests ; aucun compte Keycloak nécessaire. */
export interface TestPerson {
  id: string;
  roles: string[];
}
export const TEACHER: TestPerson = { id: 'ens-0010', roles: ['teacher'] };
export const COLLEAGUE: TestPerson = { id: 'ens-0011', roles: ['teacher'] };
export const HEAD: TestPerson = { id: 'ens-0009', roles: ['teacher', 'department-head'] };
export const STUDENT: TestPerson = { id: 'etu-0083', roles: ['student'] };
export const ADMIN: TestPerson = { id: 'adm-0001', roles: ['administration'] };
export const NO_ROLE: TestPerson = { id: 'tst-0001', roles: [] };

export type Method = 'get' | 'post' | 'put' | 'delete';

export interface TestApp {
  app: INestApplication;
  prisma: PrismaService;
  reference: FakeReferenceData;
  clock: { current: Date; now(): Date };
  /** Appelle `/api/v1/pfe-stages<path>` au nom de `person` (sans jeton si `undefined`). */
  call(
    person: TestPerson | undefined,
    method: Method,
    path: string,
    body?: object,
  ): Promise<request.Response>;
  /** La même requête, à compléter avant l'envoi (dépôt de fichier, réponse binaire). */
  request(person: TestPerson | undefined, method: Method, path: string): request.Test;
}

/** Le module, configuré comme dans l'application hôte : guard de P1, préfixe, format d'erreur. */
export async function createTestApp(): Promise<TestApp> {
  const tokens = createTestTokenIssuer();
  const reference = new FakeReferenceData();
  const clock = {
    current: new Date('2026-12-06T10:00:00Z'),
    now() {
      return this.current;
    },
  };
  const moduleRef = await Test.createTestingModule({
    imports: [IdentityAuthModule.forRoot(tokens.moduleOptions), PfeStagesModule],
  })
    .overrideProvider(ReferenceData)
    .useValue(reference)
    .overrideProvider(Clock)
    .useValue(clock)
    .compile();
  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.init();

  const open: TestApp['request'] = (person, method, path) => {
    const call = request(app.getHttpServer())[method](`/api/v1/pfe-stages${path}`);
    if (person) {
      const token = tokens.sign({
        person_id: person.id,
        preferred_username: person.id,
        name: person.id,
        roles: person.roles,
      });
      call.set('Authorization', `Bearer ${token}`);
    }
    return call;
  };

  return {
    app,
    prisma: app.get(PrismaService),
    reference,
    clock,
    request: open,
    async call(person, method, path, body) {
      const call = open(person, method, path);
      return body === undefined ? call : call.send(body);
    },
  };
}

/** Vide la base et le référentiel, à appeler dans `beforeEach`. */
export async function resetTestApp(test: TestApp): Promise<void> {
  test.reference.reset();
  test.clock.current = new Date('2026-12-06T10:00:00Z');
  // CASCADE vide aussi tout ce qui dépend des sujets ; TRUNCATE ne déclenche pas le garde du journal.
  await test.prisma.$executeRaw`
    TRUNCATE pfe_stages.subjects, pfe_stages.defense_slots, pfe_stages.notifications,
             pfe_stages.audit_events, pfe_stages.settings CASCADE`;
}
