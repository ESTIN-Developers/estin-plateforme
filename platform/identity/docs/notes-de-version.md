# Notes de version — P1 Identité et accès

## 0.2.0 — Sprint 0, suite (2026-10-29) — brouillon publié

**Ajouté**

- Paquet [`@estin/identity-auth`](../auth/README.md) 0.1.0 (NestJS 12, ESM) : guard global
  « fermé par défaut », `@Public()`, `@Roles(...)`, `@Authenticated()`, `@CurrentUser()`, erreurs
  `AUTH_*` au format commun, configuration `IDENTITY_*`, `GET /api/v1/identity/me` et `/health`.
- `@estin/identity-auth/testing` : `createTestTokenIssuer()` fabrique des jetons **signés** pour
  les comptes de test, sans Keycloak, pour les tests d'intégration des modules.

**Modifié (le contrat n'était qu'un brouillon : pas de `/v2`)**

- Comptes de test refaits sur les personnes du référentiel de P2 : `etu-0001`, `etu-0083`,
  `etu-0055`, `ens-0002`, `ens-0010`, `ens-0018`, chefs `ens-0001`, `ens-0009`, `ens-0017`,
  `adm-0001`, `tst-0001`. Les anciens `etu-0002`, `ens-0003`, `ens-0004` n'ont plus de rôle particulier.
- `department_id` prend les identifiants de P2 : `dep-cp`, `dep-ia`, `dep-cyb` (plus `dep-0001`/`dep-0002`).
- Le générateur du realm lit `platform/core-data/data/` et échoue en cas de désalignement.
- Client `estin-shell` : redirection `http://localhost:8000/*` (Caddy) au lieu de `http://localhost/*`.

**Exemple d'utilisation pour une équipe métier**

```ts
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';

@Roles('teacher', 'department-head')
@Get('my-subjects')
mine(@CurrentUser() user: AuthenticatedUser) {
  return this.subjects.findBySupervisor(user.personId); // ex. 'ens-0010'
}
```

Test d'intégration : `IdentityAuthModule.forRoot(createTestTokenIssuer().moduleOptions)` puis
`Authorization: Bearer ${tokens.tokenFor('ens-0010')}`.

## 0.1.0 — Sprint 0 (2026-10-29) — brouillon publié

Premiers contrats, en attente de validation du comité. Pas encore de code.

**Ajouté**

- Rôles `student`, `teacher`, `administration`, `department-head` et matrice des permissions du socle
  → [roles-et-permissions.md](roles-et-permissions.md)
- Format du jeton (`person_id`, `roles`, `department_id`), JSON Schema et exemple décodé
  → [format-jwt.md](format-jwt.md), [ADR-0003](../../../docs/adr/0003-claims-du-jeton.md) (Proposé)
- 8 comptes de test fictifs, mot de passe `estin-dev`, convention d'identifiants partagée avec P2
  → [comptes-de-test.md](comptes-de-test.md)
- Règles de nommage `/api/v1/<module>/…` et principe « fermé par défaut »
  → [routes-passerelle.md](routes-passerelle.md)
- Realm Keycloak de développement importable → [keycloak/README.md](../keycloak/README.md)

**Exemple d'utilisation pour une équipe métier**

```bash
# 1. Démarrer le faux serveur (voir keycloak/README.md), puis :
TOKEN=$(curl -s -X POST http://localhost:8080/realms/estin/protocol/openid-connect/token \
  -d grant_type=password -d client_id=estin-dev-cli -d username=ens-0001 -d password=estin-dev \
  | sed -E 's/.*"access_token":"([^"]+)".*/\1/')
# 2. Appeler une API (mock P2 ou votre module) avec ce jeton :
curl -H "Authorization: Bearer $TOKEN" http://localhost/api/v1/core-data/students
```

**À venir** : bibliothèque `@estin/identity-auth` (guard global, `@Roles`, `@Public`, `@CurrentUser`),
dès que l'espace de travail pnpm + Nx de P3 est disponible.
