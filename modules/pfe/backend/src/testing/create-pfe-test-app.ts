import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IdentityAuthModule } from '@estin/identity-auth';
import { createTestTokenIssuer, type TestAccountId } from '@estin/identity-auth/testing';
import { configureApp } from '@estin/shell-nest';
import { PfePrismaService } from '../database/pfe-prisma.service.js';
import { PfeModule } from '../pfe.module.js';
import { ReferentielClient } from '../referentiel/referentiel.client.js';
import { FakeReferentiel } from './fake-referentiel.js';

export interface PfeTestAppOptions {
  /** Référentiel en mémoire à utiliser ; par défaut, un référentiel vide. */
  referentiel?: FakeReferentiel;
  /** Contrôleurs propres au test, ajoutés à côté de PfeModule (ils peuvent injecter ses fournisseurs). */
  controllers?: Type<unknown>[];
  /**
   * Fournisseurs du module remplacés par une valeur (tests d'accès sans base : le service métier est
   * remplacé par un bouchon). Exemple : `[{ provide: CampaignsService, useValue: stub }]`.
   */
  overrides?: { provide: Type<unknown>; useValue: unknown }[];
}

export interface PfeTestApp {
  app: INestApplication;
  /**
   * Jeton signé pour un compte de test de P1 (`etu-0083`, `ens-0009`, `adm-0001`…) ; `claims`
   * remplace des claims du compte, par exemple `{ roles: ['teacher', 'administration'] }` pour une
   * personne à plusieurs rôles.
   */
  tokenFor(personId: string, claims?: Record<string, unknown>): string;
  /**
   * Client Prisma du module. Base : PFE_DATABASE_URL au moment de l'appel (tests `*.db.spec.ts` :
   * l'URL de createPfeTestDatabase()) ; sans requête, aucune connexion n'est ouverte.
   */
  prisma: PfePrismaService;
  /** Le référentiel en mémoire injecté à la place de ReferentielClient. */
  referentiel: FakeReferentiel;
}

/**
 * Application de test du module, configurée comme l'application hôte : préfixe /api/v1, format
 * d'erreur commun (`configureApp`), guard réel de P1 (`IdentityAuthModule`) avec des jetons signés
 * localement (aucun Keycloak), et ReferentielClient remplacé par un FakeReferentiel (aucun appel à P2).
 *
 * @example
 * const { app, tokenFor } = await createPfeTestApp();
 * await request(app.getHttpServer()).get('/api/v1/pfe/subjects').set('Authorization', `Bearer ${tokenFor('etu-0083')}`);
 */
export async function createPfeTestApp(opts: PfeTestAppOptions = {}): Promise<PfeTestApp> {
  const tokens = createTestTokenIssuer();
  const referentiel = opts.referentiel ?? new FakeReferentiel();

  const builder = Test.createTestingModule({
    imports: [IdentityAuthModule.forRoot(tokens.moduleOptions), PfeModule],
    controllers: opts.controllers ?? [],
  })
    .overrideProvider(ReferentielClient)
    .useValue(referentiel);
  for (const { provide, useValue } of opts.overrides ?? []) {
    builder.overrideProvider(provide).useValue(useValue);
  }
  const moduleRef = await builder.compile();

  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.init();

  return {
    app,
    tokenFor: (personId, claims) => tokens.tokenFor(personId as TestAccountId, claims),
    prisma: app.get(PfePrismaService),
    referentiel,
  };
}
