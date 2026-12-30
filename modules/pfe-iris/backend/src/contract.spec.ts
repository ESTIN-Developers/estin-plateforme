import { readFileSync } from 'node:fs';
import { RequestMethod, type Type } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { IS_PUBLIC_KEY, ROLES_KEY } from '@estin/identity-auth';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { PfeIrisModule } from './pfe-iris.module.js';
import { NO_ROLE, createTestApp, type HttpMethod, type TestApp } from './testing/test-app.js';

interface Contract {
  paths: Record<string, Record<string, { 'x-roles': string | string[] }>>;
}

/**
 * Périmètre des routes déjà implémentées à la phase courante.
 * Chaque phase ajoute ici les routes qu'elle implémente ; toute route présente dans le code
 * doit obligatoirement exister dans `contracts/openapi.yaml` avec exactement les mêmes rôles.
 */
const IMPLEMENTED_SCOPE = new Set<string>([
  'get /api/v1/pfe-iris/health',
  'get /api/v1/pfe-iris/subjects',
  'post /api/v1/pfe-iris/subjects',
  'get /api/v1/pfe-iris/subjects/{id}',
  'put /api/v1/pfe-iris/subjects/{id}',
  'post /api/v1/pfe-iris/subjects/{id}/submission',
  'post /api/v1/pfe-iris/subjects/{id}/review',
  'post /api/v1/pfe-iris/subjects/{id}/decision',
  'post /api/v1/pfe-iris/subjects/{id}/closure',
  'get /api/v1/pfe-iris/subjects/{id}/history',
  'get /api/v1/pfe-iris/applications',
  'post /api/v1/pfe-iris/subjects/{id}/applications',
  'post /api/v1/pfe-iris/applications/{id}/withdrawal',
  'post /api/v1/pfe-iris/applications/{id}/decision',
  'get /api/v1/pfe-iris/assignments',
  'post /api/v1/pfe-iris/assignments',
  'post /api/v1/pfe-iris/assignments/{id}/cancellation',
  'get /api/v1/pfe-iris/dossiers',
  'get /api/v1/pfe-iris/dossiers/{id}',
  'post /api/v1/pfe-iris/dossiers/{id}/documents',
  'get /api/v1/pfe-iris/dossiers/{id}/history',
  'get /api/v1/pfe-iris/document-versions/{versionId}/content',
  'get /api/v1/pfe-iris/time-slots',
  'post /api/v1/pfe-iris/time-slots',
  'put /api/v1/pfe-iris/time-slots/{id}',
  'get /api/v1/pfe-iris/teacher-eligibilities',
  'post /api/v1/pfe-iris/teacher-eligibilities',
  'put /api/v1/pfe-iris/teacher-eligibilities/{teacherId}',
  'get /api/v1/pfe-iris/teacher-unavailabilities',
  'post /api/v1/pfe-iris/teacher-unavailabilities',
  'put /api/v1/pfe-iris/teacher-unavailabilities/{id}',
  'get /api/v1/pfe-iris/defenses',
  'post /api/v1/pfe-iris/defenses',
  'post /api/v1/pfe-iris/defenses/checks',
  'get /api/v1/pfe-iris/defenses/{id}',
  'put /api/v1/pfe-iris/defenses/{id}',
  'post /api/v1/pfe-iris/defenses/{id}/completion',
  'post /api/v1/pfe-iris/defenses/{id}/cancellation',
  'post /api/v1/pfe-iris/defenses/{id}/archive',
  'get /api/v1/pfe-iris/defenses/{id}/reports',
  'post /api/v1/pfe-iris/defenses/{id}/reports',
  'get /api/v1/pfe-iris/defense-reports/{versionId}/content',
  'get /api/v1/pfe-iris/unassigned-students',
  'get /api/v1/pfe-iris/students/{studentId}/summary',
  'get /api/v1/pfe-iris/exports/{reportType}',
  'get /api/v1/pfe-iris/dashboards/me',
  'get /api/v1/pfe-iris/notifications',
  'patch /api/v1/pfe-iris/notifications/{id}/read',
]);

const contract = parse(
  readFileSync(new URL('../../contracts/openapi.yaml', import.meta.url), 'utf8'),
) as Contract;

const formatRoute = (method: string, path: string, roles: string | string[]) =>
  `${method} ${path} [${typeof roles === 'string' ? roles : [...roles].sort().join(', ')}]`;

function controllersOf(module: Type<unknown>): Type<object>[] {
  const own = (Reflect.getMetadata('controllers', module) ?? []) as Type<object>[];
  const imports = (Reflect.getMetadata('imports', module) ?? []) as Type<unknown>[];
  return [...own, ...imports.flatMap(controllersOf)];
}

function implementedRoutesFromCode(): string[] {
  return controllersOf(PfeIrisModule).flatMap((controller) => {
    const prototype = controller.prototype as Record<string, object>;
    return Object.getOwnPropertyNames(prototype).flatMap((name) => {
      const handler = prototype[name] as object;
      const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
      if (method === undefined) return [];
      const base = Reflect.getMetadata(PATH_METADATA, controller) as string;
      const route = (Reflect.getMetadata(PATH_METADATA, handler) as string) ?? '';
      const path = `/api/v1/${base}/${route}`.replace(/\/+$/, '').replace(/:(\w+)/g, '{$1}');
      const roles = Reflect.getMetadata(IS_PUBLIC_KEY, handler)
        ? 'public'
        : ((Reflect.getMetadata(ROLES_KEY, handler) ??
            Reflect.getMetadata(ROLES_KEY, controller) ??
            []) as string[]);
      return formatRoute(String(RequestMethod[method]).toLowerCase(), path, roles);
    });
  });
}

const scopedContractRoutes = Object.entries(contract.paths).flatMap(([path, operations]) =>
  Object.entries(operations)
    .filter(([method]) => IMPLEMENTED_SCOPE.has(`${method} ${path}`))
    .map(([method, operation]) => ({
      method: method as HttpMethod,
      path,
      roles: operation['x-roles'],
    })),
);

describe('contrat OpenAPI (périmètre implémenté)', () => {
  it('fait correspondre exactement le code implémenté et contracts/openapi.yaml', () => {
    const expected = scopedContractRoutes.map(({ method, path, roles }) =>
      formatRoute(method, path, roles),
    );
    expect(implementedRoutesFromCode().sort()).toEqual(expected.sort());
  });
});

describe('contrôle d’accès via le guard P1', () => {
  let test: TestApp;

  beforeAll(async () => {
    test = await createTestApp();
  });

  afterAll(() => test.app.close());

  const ALL_ROLES = ['student', 'teacher', 'department-head', 'administration'];
  const localPath = (path: string) =>
    path
      .replace('/api/v1/pfe-iris', '')
      .replace(/\{\w+\}/g, '00000000-0000-4000-8000-000000000000');

  it('autorise /health sans jeton', async () => {
    const response = await test.call(undefined, 'get', '/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  const closedRoutes = scopedContractRoutes.filter(({ roles }) => roles !== 'public');
  if (closedRoutes.length > 0) {
    it.each(closedRoutes)(
      '$method $path refuse anonyme, sans rôle et mauvais rôle',
      async ({ method, path, roles }) => {
        const anonymous = await test.call(undefined, method, localPath(path));
        expect(anonymous.status).toBe(401);
        expect(anonymous.body).toMatchObject({ code: 'AUTH_TOKEN_MISSING' });

        expect((await test.call(NO_ROLE, method, localPath(path))).status).toBe(403);
        for (const role of ALL_ROLES.filter((r) => !roles.includes(r))) {
          const forbidden = await test.call(
            { id: 'ens-0001', roles: [role] },
            method,
            localPath(path),
          );
          expect(forbidden.status, role).toBe(403);
          expect(forbidden.body).toMatchObject({ code: 'AUTH_FORBIDDEN' });
        }
      },
    );
  }
});
