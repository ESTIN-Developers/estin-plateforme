import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IdentityAuthModule } from '@estin/identity-auth';
import { createTestTokenIssuer } from '@estin/identity-auth/testing';
import { configureApp } from '@estin/shell-nest';
import request from 'supertest';
import { PrismaService } from '../database/prisma.service.js';
import { PfeIrisModule } from '../pfe-iris.module.js';
import { FakeReferenceDataClient } from '../reference/fake-reference-data.client.js';
import { ReferenceDataClient } from '../reference/reference-data.client.js';

export interface TestPerson {
  id: string;
  roles: string[];
}

export const TEACHER: TestPerson = { id: 'ens-0009', roles: ['teacher'] };
export const COLLEAGUE: TestPerson = { id: 'ens-0010', roles: ['teacher'] };
export const HEAD: TestPerson = { id: 'ens-0001', roles: ['teacher', 'department-head'] };
export const STUDENT: TestPerson = { id: 'etu-0083', roles: ['student'] };
export const ADMIN: TestPerson = { id: 'adm-0001', roles: ['administration'] };
export const NO_ROLE: TestPerson = { id: 'tst-0001', roles: [] };

export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

export interface TestApp {
  app: INestApplication;
  prisma: PrismaService;
  reference: FakeReferenceDataClient;
  call(
    person: TestPerson | undefined,
    method: HttpMethod,
    path: string,
    body?: object,
  ): Promise<request.Response>;
  request(person: TestPerson | undefined, method: HttpMethod, path: string): request.Test;
}

export async function createTestApp(): Promise<TestApp> {
  const tokens = createTestTokenIssuer();
  const reference = new FakeReferenceDataClient();
  const moduleRef = await Test.createTestingModule({
    imports: [IdentityAuthModule.forRoot(tokens.moduleOptions), PfeIrisModule],
  })
    .overrideProvider(ReferenceDataClient)
    .useValue(reference)
    .compile();

  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.init();

  const open: TestApp['request'] = (person, method, path) => {
    const req = request(app.getHttpServer())[method](`/api/v1/pfe-iris${path}`);
    if (person) {
      const token = tokens.sign({
        person_id: person.id,
        preferred_username: person.id,
        name: person.id,
        roles: person.roles,
      });
      req.set('Authorization', `Bearer ${token}`);
    }
    return req;
  };

  return {
    app,
    prisma: app.get(PrismaService),
    reference,
    request: open,
    async call(person, method, path, body) {
      const req = open(person, method, path);
      return body === undefined ? req : req.send(body);
    },
  };
}
