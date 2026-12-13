# `@estin/identity-auth`

Vérification des jetons Keycloak pour NestJS (P1 — Identité et accès).

- **Guard global « fermé par défaut »** : une route sans annotation est refusée.
- Décorateurs `@Public()`, `@Roles(...)`, `@Authenticated()`, `@CurrentUser()`.
- Erreurs `AUTH_*` au format commun `{ code, message, detail }` (catalogue `@estin/shell-errors`).
- `GET /api/v1/identity/me` et `/health`.
- `@estin/identity-auth/testing` : jetons **signés** pour les comptes de test, sans Keycloak.

Depuis 0.2.0, la vérification des jetons, les rôles et la règle `@estin.dz` (`checkEstinEmail`)
vivent dans `@estin/identity-core` (sans NestJS) et sont **réexportés ici** : rien à changer.
Guide complet (connexion, comptes, intégration) : [docs/A1-auth.md](../docs/A1-auth.md).

Contrat du jeton : [docs/format-jwt.md](../docs/format-jwt.md). Rôles : [docs/roles-et-permissions.md](../docs/roles-et-permissions.md).

## Équipes métier : protéger une route

```ts
import { Controller, Get, Param } from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';

@Controller('stages/offers')
export class OffersController {
  @Roles('student', 'teacher')
  @Get()
  list() { /* … */ }

  @Roles('department-head')
  @Get(':id/validation')
  validation(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    // Portée « son département » : à vérifier ici, avec user.departmentId.
  }
}
```

| Annotation | Effet |
|---|---|
| aucune | **403** `AUTH_FORBIDDEN` (même avec un jeton valide) |
| `@Roles('teacher', 'department-head')` | jeton valide + au moins un de ces rôles ; sinon 403 avec `detail.requiredRoles` |
| `@Authenticated()` | tout jeton valide, même sans rôle — rare, à justifier en revue |
| `@Public()` | sans jeton — sondes de santé uniquement, relu par P1 |

Une annotation sur la méthode remplace celle du contrôleur. Pas de hiérarchie : `department-head`
n'implique pas `teacher` dans `@Roles`, mais les comptes de chef ont les deux rôles.

`AuthenticatedUser` : `personId` (`ens-0009`), `roles`, `departmentId` (`dep-0002` ou `null`),
`username`, `name`, `email`. Stocker `personId`, jamais `sub`.

Les décorateurs utilisent les mêmes clés que les décorateurs provisoires de `@estin/shell-nest` :
le code déjà écrit avec ces derniers continue de fonctionner ; changer l'import à loisir.

## Tests d'intégration d'un module

```ts
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { IdentityAuthModule } from '@estin/identity-auth';
import { createTestTokenIssuer } from '@estin/identity-auth/testing';

const tokens = createTestTokenIssuer();
const moduleRef = await Test.createTestingModule({
  imports: [IdentityAuthModule.forRoot(tokens.moduleOptions), StagesModule],
}).compile();
// …
await request(server).get('/api/v1/stages/offers').set('Authorization', `Bearer ${tokens.tokenFor('etu-0083')}`);
```

- `tokenFor(id, claimsSupplémentaires?, { expiresInSeconds? })` : comptes de `TEST_ACCOUNTS`
  (les mêmes que le realm Keycloak, voir [comptes-de-test.md](../docs/comptes-de-test.md)).
- `sign(claims)` : jeton libre, pour les cas limites.
- `expiresInSeconds: -60` : jeton expiré.

(`createModuleTestApp` de `@estin/shell-nest` utilisera ce module une fois le branchement fait par P3.)

## Application hôte (P3)

```ts
import { IdentityApiModule, IdentityAuthModule } from '@estin/identity-auth';

@Module({ imports: [IdentityAuthModule.forRoot(), IdentityApiModule, ...BUSINESS_MODULES] })
export class AppModule {}
```

`IdentityAuthModule.forRoot()` enregistre le guard comme `APP_GUARD` ; l'importer **une seule fois**.
Le guard est aussi exporté (`IdentityAuthGuard`) pour un enregistrement manuel.

| Variable | Défaut | Rôle |
|---|---|---|
| `IDENTITY_ISSUER_URL` | `http://localhost:8080/realms/estin` (**obligatoire** si `NODE_ENV=production`) | `iss` attendu |
| `IDENTITY_AUDIENCE` | `estin-api` | doit figurer dans `aud` |
| `IDENTITY_JWKS_URL` | `<émetteur>/protocol/openid-connect/certs` | clés publiques ; à changer si l'API joint Keycloak par une autre adresse que l'émetteur (ex. `http://keycloak:8080/…` dans Docker) |
| `IDENTITY_CLOCK_TOLERANCE_SECONDS` | `30` | tolérance sur `exp` / `nbf` |

Les clés publiques sont mises en cache et rechargées lors d'une rotation (nouveau `kid`), au plus
une fois toutes les 30 s. Keycloak injoignable → 503 `SERVICE_UNAVAILABLE` ; la route n'est jamais ouverte.

## Ce que le guard vérifie

Signature RS256 (seul algorithme accepté) avant tout le reste, puis `iss`, `aud`, `typ = Bearer`,
`exp`/`nbf` (avec tolérance), `person_id` au format du référentiel. Les rôles inconnus du contrat
sont ignorés. Aucune dépendance externe : `node:crypto`.

## Développer

```bash
pnpm nx run-many -t lint test build -p @estin/identity-auth
```

Le test `test-accounts.spec.ts` régénère le realm à blanc (`generate-realm.mjs --check`) : il échoue
si le référentiel de P2 a changé sous un compte de test.
