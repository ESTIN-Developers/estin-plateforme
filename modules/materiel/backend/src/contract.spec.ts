import { readFileSync } from 'node:fs';
import type { INestApplication, Type } from '@nestjs/common';
import { RequestMethod } from '@nestjs/common';
import { GUARDS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { DiscoveryService, MetadataScanner, ModulesContainer, Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY, ROLES_KEY } from '@estin/identity-auth';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { JOURNAL_ACTIONS } from './journal/journal-actions.js';
import { LAB_ROLES_KEY } from './lab/decorators.js';
import { LabRoleGuard } from './lab/lab-role.guard.js';
import { PERMISSIONS } from './lab/lab-roles.js';
import { createTestApp } from './testing/test-app.js';

/** Le contrat décrit exactement les routes servies, leurs rôles de plateforme et de laboratoire. */
interface Operation {
  operationId: string;
  summary: string;
  security?: unknown[];
  'x-roles': 'public' | string[];
  'x-lab-roles'?: string[];
  responses: Record<string, { $ref?: string }>;
}

const contract = parse(
  readFileSync(new URL('../../contracts/openapi.yaml', import.meta.url), 'utf8'),
) as {
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, { enum?: string[]; properties?: never }> };
};

const described = new Map<string, Operation>(
  Object.entries(contract.paths).flatMap(([path, item]) =>
    Object.entries(item).map(
      ([method, operation]) => [`${method.toUpperCase()} ${path}`, operation] as const,
    ),
  ),
);

interface Served {
  key: string;
  roles: 'public' | string[] | undefined;
  labRoles: string[] | undefined;
  guarded: boolean;
}

function servedRoutes(app: INestApplication): Served[] {
  const reflector = app.get(Reflector);
  const scanner = new MetadataScanner();
  return new DiscoveryService(app.get(ModulesContainer))
    .getControllers()
    .flatMap(({ metatype }) => {
      const controller = metatype as Type<unknown>;
      const prototype = controller.prototype as Record<string, () => unknown>;
      const guards = (Reflect.getMetadata(GUARDS_METADATA, controller) ?? []) as unknown[];
      return scanner.getAllMethodNames(prototype).flatMap((name) => {
        const handler = prototype[name];
        if (!handler) return [];
        const path = Reflect.getMetadata(PATH_METADATA, handler) as string | undefined;
        if (path === undefined) return [];
        const targets = [handler, controller];
        const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as number];
        const segments = ['api/v1', Reflect.getMetadata(PATH_METADATA, controller) as string, path]
          .join('/')
          .split('/')
          .filter(Boolean)
          .map((part) => (part.startsWith(':') ? `{${part.slice(1)}}` : part));
        return [
          {
            key: `${method} /${segments.join('/')}`,
            roles: reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)
              ? ('public' as const)
              : reflector.getAllAndOverride<string[] | undefined>(ROLES_KEY, targets),
            labRoles: reflector.get<string[] | undefined>(LAB_ROLES_KEY, handler),
            guarded: guards.includes(LabRoleGuard),
          },
        ];
      });
    });
}

describe('contrat OpenAPI du module', () => {
  let app: INestApplication;
  let served: Served[];

  beforeAll(async () => {
    ({ app } = await createTestApp());
    served = servedRoutes(app);
  });
  afterAll(() => app.close());

  it('décrit exactement les routes servies', () => {
    expect(served.map((route) => route.key).sort()).toEqual([...described.keys()].sort());
  });

  it('annonce exactement les rôles appliqués par les deux guards', () => {
    for (const route of served) {
      const operation = described.get(route.key);
      expect([...[route.roles ?? 'closed'].flat()].sort(), route.key).toEqual(
        [...[operation?.['x-roles']].flat()].sort(),
      );
      expect([...(route.labRoles ?? [])].sort(), route.key).toEqual(
        [...(operation?.['x-lab-roles'] ?? [])].sort(),
      );
    }
  });

  it('ne laisse sans rôle de laboratoire que la sonde de santé', () => {
    const open = served.filter((route) => !route.guarded || !route.labRoles?.length);
    expect(open.map((route) => route.key)).toEqual(['GET /api/v1/materiel/health']);
    expect(open[0]?.roles).toBe('public');
  });

  it('donne à chaque opération un identifiant unique, un résumé et les erreurs communes', () => {
    const ids = [...described.values()].map((operation) => operation.operationId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const [key, operation] of described) {
      expect(operation.summary, key).toBeTruthy();
      if (operation['x-roles'] === 'public') continue;
      for (const [status, response] of Object.entries(operation.responses)) {
        if (Number(status) >= 400) {
          expect(response.$ref, `${key} ${status}`).toBe('#/components/responses/Error');
        }
      }
      expect(Object.keys(operation.responses), key).toEqual(expect.arrayContaining(['401', '403']));
    }
  });

  it('énumère les mêmes actions et les mêmes droits que le code', () => {
    const { JournalAction, Me } = contract.components.schemas;
    expect(JournalAction?.enum).toEqual([...JOURNAL_ACTIONS]);
    const me = Me as unknown as { properties: { permissions: { items: { enum: string[] } } } };
    expect(me.properties.permissions.items.enum).toEqual(Object.keys(PERMISSIONS));
  });
});
