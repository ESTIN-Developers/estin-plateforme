# Notes de version — P1 Identité et accès

## 0.7.0 — Sprint 3, A1-06 Journal d'audit des comptes (2026-12-24) — brouillon publié

**Ajouté**

- `@estin/identity-accounts` 0.2.0 : persistance du journal d'audit dans le schéma
  PostgreSQL dédié `identity_audit` (Prisma ; migration `20261224000000_init_audit_events`,
  applicable sur base vide) via le nouveau port `AuditEventStore` — l'interface
  `AccountAuditSink` d'A1-02 devient le point d'écriture du magasin branché, sans changement
  du service des comptes. `forRoot({ auditStore })` ou `{ auditDatabaseUrl }` (variable
  `IDENTITY_AUDIT_DATABASE_URL` lue à défaut) ; sans magasin, journal applicatif inchangé et
  consultation en 503. `InMemoryAuditStore` pour les tests (`@estin/identity-accounts/testing`).
- `GET /api/v1/identity/audit-events` : consultation lecture seule réservée à
  `administration`, filtres `actor`/`target`/`action`/`from`/`to`, pagination (plus récent
  d'abord). Une entrée par action sensible réussie, aucune pour un refus ou un sans-effet,
  aucun secret — vérifié par tests d'intégration.
- Contrat OpenAPI 0.7.0 (tag `audit`, schémas `AuditEvent`/`AuditEventPage`) ; guides
  [A1-audit.md](A1-audit.md), [README du paquet](../accounts/README.md) ; matrice des rôles
  complétée (`identity:audit-events:read`).

**Exemple d'utilisation pour une équipe métier** — rien ne change dans votre code : les
actions d'administration des comptes que vous déclenchez en développement ou en staging sont
désormais traçables. En tant qu'administrateur de test :

```bash
curl -X PATCH …/api/v1/identity/accounts/etu-0083 \
  -H "Authorization: Bearer $JETON_ADMIN" -H 'Content-Type: application/json' \
  -d '{"enabled": false}'
curl '…/api/v1/identity/audit-events?target=etu-0083&action=account.deactivated' \
  -H "Authorization: Bearer $JETON_ADMIN"
# → une seule entrée : actor adm-0001, changes { enabled: { from: true, to: false } }
```

## 0.6.0 — Sprint 3, A1-08 Double authentification TOTP des rôles sensibles (2026-12-22) — brouillon publié

**Ajouté**

- Realm `estin` : flux navigateur `browser-estin-mfa` avec TOTP obligatoire au prochain login pour
  `administration` et `department-head` ; enrôlement automatique par l'action native
  `CONFIGURE_TOTP` si le compte n'a pas encore de facteur. L'obligation dépend du rôle (aucune
  action requise par utilisateur) : un compte créé ou promu plus tard est soumis au prochain login.
- Politique OTP du realm : TOTP 6 chiffres, SHA-1, 30 s, fenêtre de tolérance 1, code non
  réutilisable.
- Thème `estin` : écrans OTP natifs (saisie et configuration) en français.
- Flux `estin-dev-cli-direct-grant` sur le seul client `estin-dev-cli` : les scripts et tests
  `curl` gardent le mot de passe seul (développement et staging uniquement ; le flux
  `direct grant` du realm reste inchangé).
- [ADR-0010](../../../docs/adr/0010-double-authentification.md) (Proposé) ; documentation
  [A1-auth.md §10](A1-auth.md#10-double-authentification-totp-a1-08) ; vérification sur Keycloak
  26.8.1.

**Modifié**

- Connexion navigateur des comptes sensibles (`adm-0001`, `ens-0001`, `ens-0009`, `ens-0017`) :
  premier login → configuration d'une application d'authentification, puis code à chaque
  connexion. Les autres rôles ne changent pas.
- Récupération : un administrateur supprime le credential OTP du compte dans la console Keycloak ;
  le login navigateur suivant réimpose l'enrôlement. Pas de code de secours ni de courriel dans
  cette version.

**Exemple d'utilisation pour une équipe métier** — aucun changement de code :

```bash
# Tests curl inchangés (développement et staging uniquement) :
TOKEN_URL=http://localhost:8080/realms/estin/protocol/openid-connect/token
curl -s $TOKEN_URL -d grant_type=password -d client_id=estin-dev-cli \
  -d username=adm-0001@estin.dz -d password=estin-dev
```

Dans un navigateur, vos pages appellent toujours `/connexion` : pour un compte à rôle sensible,
Keycloak ajoute ses pages OTP natives en français avant de revenir sur `/connexion/retour`. Pour
un test navigateur automatisé sans étape OTP, utiliser un compte non sensible (`etu-0083`,
`ens-0010`) ou prévoir l'enrôlement.

## 0.6.0 — Sprint 2, A1-03 Attribution des rôles et permissions (2026-12-15) — brouillon publié

**Ajouté**

- Catalogue unique des rôles et permissions déduites dans `@estin/identity-core`
  (`ROLE_CATALOG`, `effectivePermissions`) et contrat machine
  [`contracts/roles.json`](../contracts/roles.json).
- API d'attribution des rôles dans `@estin/identity-accounts` :
  - `GET /api/v1/identity/roles` (catalogue, `administration`) ;
  - `GET /api/v1/identity/accounts/{personId}/roles` (`administration` ou `department-head`
    limité à son département) ;
  - `PUT /api/v1/identity/accounts/{personId}/roles` (remplacement complet, `administration`).
- Règles : `department-head` exige `teacher` et une vérification auprès de P2 (`headTeacherId`) ;
  protection de l'auto-rétrogradation et du dernier administrateur actif ; fin des sessions et
  audit `account.roles_replaced` sur changement effectif ; opération idempotente.
- Adaptateur P2 (`CORE_DATA_API_URL`) pour le rattachement et le chef de département ;
  verrou de sérialisation des mutations de rôles.
- Formulaire « Rôles et permissions » dans la page d'édition d'un compte
  (`@estin/identity-web/admin`).
- Droits Keycloak du compte de service complétés : `view-clients`, `query-clients`.
- Contrat OpenAPI 0.6.0 ; documentation [A1-roles.md](A1-roles.md).

**Modifié**

- `PATCH /api/v1/identity/accounts/{personId}` avec `role` passe par le même service : conserve
  `teacher` avec `department-head` et applique la protection du dernier administrateur actif.
- Les rôles renvoyés par l'API sont dans l'ordre canonique (`student`, `teacher`, `administration`,
  `department-head`).

**Exemple d'utilisation pour une équipe métier** — lire les permissions déduites d'un rôle :

```ts
import { ROLE_CATALOG, effectivePermissions } from '@estin/identity-core';

const permissions = effectivePermissions(['teacher', 'department-head']);
// ex. { code: 'core-data:students:read', scope: 'all' }
```

**Exemple pour l'administration** : remplacer les rôles d'un compte via l'API (voir §6 de
[A1-roles.md](A1-roles.md)) ou via `/administration/comptes/{personId}`. Les jetons déjà émis
gardent les anciens rôles jusqu'à expiration (5 min au plus) ; les jetons de rafraîchissement sont
invalides immédiatement.


## 0.5.0 — Sprint 2, A1-04 Réinitialisation du mot de passe par courriel (2026-12-14) — brouillon publié

**Ajouté**

- Realm Keycloak : `resetPasswordAllowed: true` — le lien « Mot de passe oublié ? » du thème
  `estin` ouvre le flux natif Keycloak (courriel à lien unique, puis choix du nouveau mot de
  passe). Aucun nouvel endpoint, aucun changement d'API ni de contrat OpenAPI.
- Thème `estin` : textes français du flux (demande, confirmation générique sans confirmation
  d'existence du compte, nouveau mot de passe).
- SMTP du realm en développement : Mailpit sans authentification (`mailpit:1025`), courriels des
  comptes fictifs `@estin.dz` capturés localement, aucun secret commité. En staging, le SMTP réel
  se configure dans la console Keycloak (voir A1-auth §7A).
- Guide [A1-auth.md](A1-auth.md) §7A ; vérification bout en bout sur Keycloak réel effectuée
  (adresse inconnue et compte désactivé : aucun courriel ; adresse valide : nouveau mot de passe
  accepté, ancien refusé).

**Exemple d'utilisation pour une équipe métier** — rien ne change dans votre code : vos
utilisateurs récupèrent leur accès depuis la page de connexion Keycloak (« Mot de passe
oublié ? »). En développement, le courriel arrive dans Mailpit (service Compose de P3, demandé
dans `interfaces.md`) ; en staging, il part par le SMTP ESTIN configuré par l'infra.

## 0.4.0 — Sprint 1, A1-02 Gestion des comptes par un administrateur (2026-11-29) — brouillon publié

**Ajouté**

- Paquet [`@estin/identity-accounts`](../accounts/) 0.1.0 (NestJS) : `GET/POST /api/v1/identity/accounts`,
  `GET/PATCH /api/v1/identity/accounts/{personId}` ; réservé à `administration` ; mot de passe
  provisoire à changer à la première connexion ; désactivation avec fermeture des sessions ;
  pas d'auto-désactivation ; journal `[IdentityAccountsAudit]` ; `InMemoryAccountDirectory` pour les tests.
- `@estin/identity-web` 0.2.0 : pages `@estin/identity-web/admin` (`AccountsPage`,
  `NewAccountPage`, `EditAccountPage`) ; le proxy réserve `/administration/*` aux administrateurs (403).
- `@estin/identity-core` : `ACCOUNT_MANAGER_ROLES`.
- Realm : client confidentiel `estin-identity-admin` (compte de service, secret par variable
  d'environnement) ; politique de mot de passe (8 caractères, différent de l'identifiant et de l'adresse).
- Contrat OpenAPI 0.4.0 ; [ADR-0006](../../../docs/adr/0006-gestion-des-comptes.md) (Proposé).

**Exemple d'utilisation pour une équipe métier** — tester un module qui dépend des comptes :

```ts
import { IdentityAccountsModule } from '@estin/identity-accounts';
import { InMemoryAccountDirectory } from '@estin/identity-accounts/testing';

IdentityAccountsModule.forRoot({
  directory: new InMemoryAccountDirectory([{ personId: 'etu-0083', roles: ['student'] }]),
});
```

## 0.3.0 — Sprint 1, A1-01 Connexion avec une adresse @estin.dz (2026-11-29) — brouillon publié

**Ajouté**

- Paquet [`@estin/identity-web`](../web/) 0.1.0 (Next.js 16) : connexion OIDC (code
  d'autorisation + PKCE, `openid-client`), session chiffrée en cookie `HttpOnly` (`jose`),
  renouvellement du jeton, déconnexion (révocation + fin de session Keycloak), proxy « fermé par
  défaut », composants `LoginForm`, `AccountHome`, `LogoutButton`. Branchement : P3.
- Paquet `@estin/identity-core` 0.1.0 : noyau sans framework (vérification des jetons, rôles,
  `checkEstinEmail`, `ALLOWED_EMAIL_DOMAIN = 'estin.dz'`, `ROLE_LABELS`).
- Thème Keycloak `estin` (messages en français) ; anti force brute dans le realm.
- Contrat OpenAPI [`contracts/identity.openapi.yaml`](../contracts/identity.openapi.yaml)
  (`/identity/health`, `/identity/me`).
- Guide [A1-auth.md](A1-auth.md) ; [ADR-0005](../../../docs/adr/0005-connexion-coque-oidc.md) (Proposé).
- Compte de test désactivé `tst-0002`.

**Modifié**

- Adresses de connexion : uniquement `@estin.dz`. Comptes de test : `<identifiant>@estin.dz`
  (ex. `etu-0083@estin.dz`). Le claim `email` suit (affichage uniquement : non cassant).
- Jeton d'accès : 15 min → **5 min**.
- `department_id` aligné sur le référentiel de P2 0.2.0 : `dep-0001` (CP), `dep-0002` (IA),
  `dep-0003` (CYB). Le realm exporté était désaligné depuis la fusion de P2.
- `@estin/identity-auth` 0.2.0 : le code sans framework a rejoint `@estin/identity-core` ;
  tout reste exporté par `@estin/identity-auth` (aucun import à changer).

**Exemple d'utilisation pour une équipe métier** — rien ne change dans votre code :

```ts
@Roles('student')
@Get('mine')
mine(@CurrentUser() user: AuthenticatedUser) {
  return this.items.findFor(user.personId); // user.email === 'etu-0083@estin.dz'
}
```

Se connecter en local : `etu-0083@estin.dz` / `estin-dev` (voir [A1-auth.md](A1-auth.md)).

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
