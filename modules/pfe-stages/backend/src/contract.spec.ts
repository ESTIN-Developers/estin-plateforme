import { readFileSync } from 'node:fs';
import { RequestMethod, type Type } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { IS_PUBLIC_KEY, ROLES_KEY } from '@estin/identity-auth';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { PfeStagesModule } from './pfe-stages.module.js';
import { NO_ROLE, createTestApp, type Method, type TestApp } from './testing/test-app.js';

interface Contract {
  paths: Record<string, Record<string, { 'x-roles': string | string[] }>>;
}

const contract = parse(
  readFileSync(new URL('../../contracts/openapi.yaml', import.meta.url), 'utf8'),
) as Contract;

const describeRoute = (method: string, path: string, roles: string | string[]) =>
  `${method} ${path} [${typeof roles === 'string' ? roles : [...roles].sort().join(', ')}]`;

const contractRoutes = Object.entries(contract.paths).flatMap(([path, operations]) =>
  Object.entries(operations).map(([method, operation]) => ({
    method: method as Method,
    path,
    roles: operation['x-roles'],
  })),
);

/** Contrôleurs d'un module et des modules qu'il importe. */
function controllersOf(module: Type<unknown>): Type<object>[] {
  const own = (Reflect.getMetadata('controllers', module) ?? []) as Type<object>[];
  const imports = (Reflect.getMetadata('imports', module) ?? []) as Type<unknown>[];
  return [...own, ...imports.flatMap(controllersOf)];
}

function codeRoutes(): string[] {
  return controllersOf(PfeStagesModule).flatMap((controller) => {
    const prototype = controller.prototype as Record<string, object>;
    return Object.getOwnPropertyNames(prototype).flatMap((name) => {
      const handler = prototype[name] as object;
      const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
      if (method === undefined) return [];
      const base = Reflect.getMetadata(PATH_METADATA, controller) as string;
      const route = Reflect.getMetadata(PATH_METADATA, handler) as string;
      const path = `/api/v1/${base}/${route}`.replace(/\/+$/, '').replace(/:(\w+)/g, '{$1}');
      const roles = Reflect.getMetadata(IS_PUBLIC_KEY, handler)
        ? 'public'
        : ((Reflect.getMetadata(ROLES_KEY, handler) ??
            Reflect.getMetadata(ROLES_KEY, controller) ??
            []) as string[]);
      return describeRoute(String(RequestMethod[method]).toLowerCase(), path, roles);
    });
  });
}

describe('contrat OpenAPI', () => {
  it('décrit exactement les routes du code et leurs rôles', () => {
    const expected = contractRoutes.map(({ method, path, roles }) =>
      describeRoute(method, path, roles),
    );
    expect(codeRoutes().sort()).toEqual(expected.sort());
  });
});

describe('accès (guard de P1, sans base de données)', () => {
  let test: TestApp;
  beforeAll(async () => {
    test = await createTestApp();
  });
  afterAll(() => test.app.close());

  const ALL_ROLES = ['student', 'teacher', 'department-head', 'administration'];
  const local = (path: string) =>
    path
      .replace('/api/v1/pfe-stages', '')
      .replace(/\{\w+\}/g, '00000000-0000-4000-8000-000000000000');

  it('la sonde de santé est publique', async () => {
    const response = await test.call(undefined, 'get', '/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  const closed = contractRoutes.filter(({ roles }) => roles !== 'public');
  it.each(closed)('$method $path refuse tout autre rôle', async ({ method, path, roles }) => {
    const anonymous = await test.call(undefined, method, local(path));
    expect(anonymous.status).toBe(401);
    expect(anonymous.body).toMatchObject({ code: 'AUTH_TOKEN_MISSING' });

    expect((await test.call(NO_ROLE, method, local(path))).status).toBe(403);
    for (const role of ALL_ROLES.filter((name) => !roles.includes(name))) {
      const response = await test.call({ id: 'ens-0001', roles: [role] }, method, local(path));
      expect(response.status, role).toBe(403);
      expect(response.body).toMatchObject({ code: 'AUTH_FORBIDDEN' });
    }
  });
});
