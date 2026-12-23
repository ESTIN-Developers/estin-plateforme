import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { configureApp } from '@estin/shell-nest';
import {
  createTestTokenIssuer,
  type TestAccountId,
  type TestTokenIssuer,
} from '@estin/identity-auth/testing';
import { AppModule } from '../app.module.js';

export const PREFIX = '/api/v1/core-data';

export interface TestApp {
  readonly app: INestApplication;
  readonly tokens: TestTokenIssuer;
}

/**
 * Démarre le service en mémoire avec un émetteur de jetons local (paire RSA éphémère).
 * Aucun Keycloak, aucun réseau : `createTestTokenIssuer()` fournit les clés au guard.
 */
export async function createTestApp(): Promise<TestApp> {
  const tokens = createTestTokenIssuer();
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.forRoot(tokens.moduleOptions)],
  }).compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  // Import CSV (Lot 2) : corps texte brut.
  app.useBodyParser('text', { type: ['text/csv', 'text/plain'], limit: '5mb' });
  // Fichiers (Sprint 3) : contenu base64, 5 Mo décodés soit ~7 Mo de JSON.
  app.useBodyParser('json', { limit: '8mb' });
  app.setGlobalPrefix(PREFIX.replace(/^\//, ''));
  await app.init();
  return { app, tokens };
}

/** En-tête `Authorization` pour un compte de test. */
export function bearer(
  tokens: TestTokenIssuer,
  account: TestAccountId,
  claims: Record<string, unknown> = {},
  options: { readonly expiresInSeconds?: number } = {},
): string {
  return `Bearer ${tokens.tokenFor(account, claims, options)}`;
}
