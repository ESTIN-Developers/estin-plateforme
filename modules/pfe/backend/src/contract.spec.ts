import { readFileSync } from 'node:fs';
import { METHODS } from 'node:http';
import type { INestApplication, Type } from '@nestjs/common';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { DiscoveryService, MetadataScanner, ModulesContainer, Reflector } from '@nestjs/core';
import { AUTHENTICATED_KEY, IS_PUBLIC_KEY, ROLES_KEY } from '@estin/identity-auth';
import { API_PREFIX } from '@estin/shell-nest';
import { parse } from 'yaml';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPfeTestApp } from './testing/create-pfe-test-app.js';

/**
 * Garde du contrat : contracts/openapi.yaml décrit exactement les routes servies par le module
 * (dans les deux sens), avec exactement les rôles appliqués par le guard de P1.
 *
 * Les routes sont lues dans l'application démarrée (createPfeTestApp, configurée comme l'hôte), de
 * deux façons indépendantes qui doivent concorder :
 * - le routeur Express : les routes réellement servies, quelle que soit la façon dont Nest les a
 *   enregistrées (préfixe global, modules dynamiques, `forwardRef`, méthodes héritées…) ;
 * - le conteneur Nest (`DiscoveryService` + `MetadataScanner`, comme le `RouterExplorer` de Nest) :
 *   pour chaque route, le contrôleur et la méthode, donc les rôles, lus avec
 *   `Reflector.getAllAndOverride([méthode, classe])` comme le guard.
 * Un enregistrement que la seconde lecture ne sait pas reconstituer (préfixe de `RouterModule`,
 * versionnage, chemin hors du préfixe global…) fait diverger les deux listes : le test échoue au
 * lieu d'ignorer la route.
 *
 * L'application de test n'héberge que PfeModule (IdentityAuthModule n'apporte que le guard) :
 * toutes ses routes sont celles du module.
 */

/** Méthodes d'un « path item » OpenAPI 3. */
const OPENAPI_METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];
/** Autres champs admis d'un path item (pas de `$ref` : ses opérations échapperaient au contrôle). */
const PATH_ITEM_FIELDS = ['summary', 'description', 'servers', 'parameters'];
const PLATFORM_ROLES = ['student', 'teacher', 'administration', 'department-head'];
const ERROR_REF = '#/components/responses/Error';
const HEALTH = 'GET /api/v1/pfe/health';

/**
 * Accès à une route : `public`, la liste triée des rôles admis, `authenticated` (tout jeton
 * valide) ou `closed` (aucune annotation : 403 pour tous). Le contrat ne connaît que les deux
 * premiers (`x-roles`).
 */
type Access = 'public' | 'authenticated' | 'closed' | string[];

interface Operation {
  operationId?: string;
  summary?: string;
  'x-roles'?: 'public' | string[];
  security?: unknown[];
  responses?: Record<string, { $ref?: string }>;
}

interface Contract {
  paths?: Record<string, Record<string, unknown>>;
}

const contract = parse(
  readFileSync(new URL('../../contracts/openapi.yaml', import.meta.url), 'utf8'),
) as Contract;

/** Clé d'une route : `GET /api/v1/pfe/subjects/{ref}`. */
const contractRoutes = new Map<string, Operation>();
/**
 * Champs d'un path item qui ne sont ni une méthode ni un champ connu : une méthode mal écrite
 * (`gett`) échapperait sinon au contrôle.
 */
const unknownPathItemFields: string[] = [];
for (const [path, item] of Object.entries(contract.paths ?? {})) {
  for (const [field, value] of Object.entries(item)) {
    if (OPENAPI_METHODS.includes(field)) {
      contractRoutes.set(`${field.toUpperCase()} ${path}`, value as Operation);
    } else if (!PATH_ITEM_FIELDS.includes(field) && !field.startsWith('x-')) {
      unknownPathItemFields.push(`${path} ${field}`);
    }
  }
}

const contractAccess = (operation: Operation | undefined): Access | undefined => {
  const roles = operation?.['x-roles'];
  return Array.isArray(roles) ? [...roles].sort() : roles;
};

const asArray = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).map((item) => String(item ?? ''));

/** Chemin au format OpenAPI : segments joints, `:param` → `{param}`, sans `/` final. */
const openApiPath = (...parts: string[]): string =>
  '/' +
  parts
    .flatMap((part) => part.split('/'))
    .filter((segment) => segment !== '')
    .map((segment) => (segment.startsWith(':') ? `{${segment.slice(1)}}` : segment))
    .join('/');

const duplicates = (keys: string[]): string[] =>
  [...new Set(keys.filter((key, index) => keys.indexOf(key) !== index))].sort();

// ---------------------------------------------------------------------------------------------
// Lecture 1 : le routeur Express de l'application démarrée.
// ---------------------------------------------------------------------------------------------

interface ExpressLayer {
  route?: { path: string | string[]; methods: Record<string, boolean> };
  match(path: string): boolean;
}

interface ServedRoute {
  key: string;
  /** Exemple de chemin servi par la route (paramètres remplacés par une valeur quelconque). */
  samplePath: string;
  /** Méthode Express (`get`, `post`…). */
  method: string;
  /** Position de la couche dans la pile Express (ordre de résolution des requêtes). */
  index: number;
}

interface ServedRoutes {
  stack: ExpressLayer[];
  routes: ServedRoute[];
  /**
   * Couches enregistrées pour toutes les méthodes (`app.all`) : c'est ainsi que Nest pose un
   * middleware `forRoutes({ path, method: RequestMethod.ALL })`. Elles passent la main (`next()`) :
   * ce ne sont pas des routes. Un `@All()` de contrôleur serait enregistré de la même façon ; il
   * apparaîtrait alors dans les routes du conteneur sans contrepartie ici, et le test échouerait.
   */
  allMethodLayers: string[];
}

function servedRoutes(app: INestApplication): ServedRoutes {
  const express = app.getHttpAdapter().getInstance<{ router: { stack: ExpressLayer[] } }>();
  const stack = express.router.stack;
  const routes: ServedRoute[] = [];
  const allMethodLayers: string[] = [];
  stack.forEach((layer, index) => {
    const route = layer.route;
    if (!route) return; // middleware `app.use` : pas une route
    const methods = Object.keys(route.methods).filter((method) => route.methods[method]);
    const forAllMethods =
      methods.includes('_all') || METHODS.every((method) => methods.includes(method.toLowerCase()));
    for (const path of asArray(route.path)) {
      if (forAllMethods) {
        allMethodLayers.push(`ALL ${openApiPath(path)}`);
        continue;
      }
      for (const method of methods) {
        routes.push({
          key: `${method.toUpperCase()} ${openApiPath(path)}`,
          samplePath: path.replace(/:\w+/g, 'valeur-quelconque'),
          method,
          index,
        });
      }
    }
  });
  return { stack, routes, allMethodLayers };
}

/**
 * Routes masquées : Express sert la première couche qui correspond. Un chemin fixe déclaré après
 * un chemin paramétré de même forme (`GET /x/export` après `GET /x/:ref`) n'est jamais atteint.
 */
function shadowedRoutes(stack: ExpressLayer[], routes: ServedRoute[]): string[] {
  return routes.flatMap((route) => {
    const earlier = routes.find(
      (other) =>
        other.index < route.index &&
        other.method === route.method &&
        stack[other.index]?.match(route.samplePath),
    );
    return earlier ? [`${route.key} masquée par ${earlier.key}`] : [];
  });
}

// ---------------------------------------------------------------------------------------------
// Lecture 2 : les contrôleurs du conteneur Nest démarré, et l'accès que le guard leur applique.
// ---------------------------------------------------------------------------------------------

interface DiscoveredRoute {
  key: string;
  /** `Contrôleur.méthode`, pour les messages d'échec. */
  handler: string;
  access: Access;
}

/** Même lecture que `IdentityAuthGuard.canActivate` : la méthode l'emporte sur la classe. */
function accessOf(reflector: Reflector, handler: object, controller: Type<unknown>): Access {
  const targets = [handler, controller];
  if (reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return 'public';
  const roles = reflector.getAllAndOverride<string[] | undefined>(ROLES_KEY, targets);
  if (roles !== undefined) return [...roles].sort();
  if (reflector.getAllAndOverride<boolean>(AUTHENTICATED_KEY, targets)) return 'authenticated';
  return 'closed';
}

function discoveredRoutes(app: INestApplication): DiscoveredRoute[] {
  const discovery = new DiscoveryService(app.get(ModulesContainer));
  const scanner = new MetadataScanner();
  const reflector = app.get(Reflector);

  return discovery.getControllers().flatMap(({ metatype }) => {
    const controller = metatype as Type<unknown>;
    const prototype = controller.prototype as Record<string, object>;
    const controllerPaths = asArray(Reflect.getMetadata(PATH_METADATA, controller));

    // getAllMethodNames remonte la chaîne des prototypes : les méthodes héritées comptent.
    return scanner.getAllMethodNames(prototype).flatMap((name) => {
      const handler = prototype[name] as object;
      const methodPaths: unknown = Reflect.getMetadata(PATH_METADATA, handler);
      if (methodPaths === undefined) return []; // méthode sans @Get/@Post… : pas une route
      const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as number];
      const access = accessOf(reflector, handler, controller);
      return controllerPaths.flatMap((controllerPath) =>
        asArray(methodPaths).map((methodPath) => ({
          key: `${method} ${openApiPath(API_PREFIX, controllerPath, methodPath)}`,
          handler: `${controller.name}.${name}`,
          access,
        })),
      );
    });
  });
}

describe('contrat OpenAPI du module', () => {
  let app: INestApplication;
  let served: ServedRoute[];
  let allMethodLayers: string[];
  let shadowed: string[];
  let discovered: DiscoveredRoute[];

  beforeAll(async () => {
    ({ app } = await createPfeTestApp());
    const express = servedRoutes(app);
    served = express.routes;
    allMethodLayers = express.allMethodLayers;
    shadowed = shadowedRoutes(express.stack, express.routes);
    discovered = discoveredRoutes(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('le routeur démarré et les contrôleurs du conteneur Nest donnent les mêmes routes, sans doublon ni route masquée', () => {
    const servedKeys = served.map((route) => route.key);
    const discoveredKeys = discovered.map((route) => route.key);
    expect(servedKeys.length).toBeGreaterThan(0);
    // Seule couche « toutes méthodes » : CallerTokenMiddleware (PfeModule.configure).
    expect(allMethodLayers).toEqual(['ALL /api/v1/pfe/{*rest}']);
    expect(duplicates(servedKeys)).toEqual([]);
    expect(duplicates(discoveredKeys)).toEqual([]);
    expect(shadowed).toEqual([]);
    expect([...discoveredKeys].sort()).toEqual([...servedKeys].sort());
  });

  it('le contrat décrit exactement les routes servies, dans les deux sens', () => {
    expect(unknownPathItemFields).toEqual([]);
    const servedKeys = new Set(served.map((route) => route.key));
    expect({
      servedButNotInContract: [...servedKeys].filter((key) => !contractRoutes.has(key)).sort(),
      inContractButNotServed: [...contractRoutes.keys()]
        .filter((key) => !servedKeys.has(key))
        .sort(),
    }).toEqual({ servedButNotInContract: [], inContractButNotServed: [] });
  });

  it('chaque route a exactement les rôles du contrat (rôles de la méthode, sinon du contrôleur, comme le guard)', () => {
    const mismatches = discovered
      .filter(({ key }) => contractRoutes.has(key))
      .filter(
        ({ key, access }) =>
          JSON.stringify(access) !== JSON.stringify(contractAccess(contractRoutes.get(key))),
      )
      .map(
        ({ key, handler, access }) =>
          `${key} (${handler}) : code ${JSON.stringify(access)}, contrat ${JSON.stringify(
            contractAccess(contractRoutes.get(key)) ?? null,
          )}`,
      );
    expect(mismatches).toEqual([]);
  });

  it('aucune route @Public() sauf health', () => {
    const publicRoutes = discovered
      .filter(({ access }) => access === 'public')
      .map(({ key }) => key);
    expect(publicRoutes).toEqual([HEALTH]);

    const publicInContract = [...contractRoutes]
      .filter(([, operation]) => operation['x-roles'] === 'public')
      .map(([key]) => key);
    expect(publicInContract).toEqual([HEALTH]);
  });

  it('chaque opération du contrat a un operationId unique, des rôles valides et les erreurs communes', () => {
    const operationIds = [...contractRoutes.values()].map((operation) => operation.operationId);
    expect(operationIds.every((id) => typeof id === 'string' && id.length > 0)).toBe(true);
    expect(new Set(operationIds).size).toBe(operationIds.length);

    for (const [key, operation] of contractRoutes) {
      expect(key.split(' ')[1], key).toMatch(/^\/api\/v1\/pfe(\/|$)/);
      expect(operation.summary, key).toBeTruthy();
      const roles = operation['x-roles'];
      if (roles === 'public') {
        expect(operation.security, key).toEqual([]);
        continue;
      }
      expect(Array.isArray(roles) && roles.length > 0, key).toBe(true);
      for (const role of roles ?? []) expect(PLATFORM_ROLES, key).toContain(role);
      expect(operation.responses?.['401']?.$ref, key).toBe(ERROR_REF);
      expect(operation.responses?.['403']?.$ref, key).toBe(ERROR_REF);
      for (const [status, response] of Object.entries(operation.responses ?? {})) {
        if (Number(status) >= 400) expect(response.$ref, `${key} ${status}`).toBe(ERROR_REF);
      }
    }
  });
});
