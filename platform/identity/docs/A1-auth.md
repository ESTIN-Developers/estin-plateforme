# A1 — Authentification et comptes

- **Propriétaire** : P1 — Identité et accès

- **Stories** : A1-01 (connexion avec une adresse @estin.dz) — A1-02 (gestion des comptes par
  un administrateur) — A1-04 (réinitialisation du mot de passe par courriel) — A1-08 (double
  authentification TOTP des rôles sensibles)
- **Décisions** : [ADR-0005](../../../docs/adr/0005-connexion-coque-oidc.md) (connexion),
  [ADR-0006](../../../docs/adr/0006-gestion-des-comptes.md) (comptes) et
  [ADR-0010](../../../docs/adr/0010-double-authentification.md) (2FA), Proposés, sur la base

- **Stories** : A1-01 (connexion avec une adresse @estin.dz) — A1-02 (gestion des comptes par un administrateur) — A1-03 ([attribution des rôles](A1-roles.md)) — A1-04 (réinitialisation du mot de passe par courriel)
- **Décisions** : [ADR-0005](../../../docs/adr/0005-connexion-coque-oidc.md) (connexion) et
  [ADR-0006](../../../docs/adr/0006-gestion-des-comptes.md) (comptes), Proposés, sur la base

  d'ADR-0002 (Keycloak) et d'ADR-0003 (claims du jeton)

## 1. Vue d'ensemble

```text
Navigateur ──► coque Next.js (P3) ──────────────► API NestJS hôte (P3)
   │            @estin/identity-web (P1)            @estin/identity-auth (P1)
   │            - /connexion : adresse @estin.dz    - guard global « fermé par défaut »
   │            - session chiffrée (cookie HttpOnly)- vérifie le jeton (RS256, iss, aud…)
   │            - renouvelle le jeton d'accès       - @Roles(...), @CurrentUser()
   ▼
Keycloak (realm « estin », P1) : mots de passe, sessions, signature des jetons,
blocage après 5 échecs, comptes désactivés, thème « estin » en français
```

| Paquet | Rôle | Pour qui |
|---|---|---|
| `@estin/identity-core` | Sans framework : vérification des jetons, rôles, règle `@estin.dz` | interne P1 (réexporté) |
| `@estin/identity-auth` | NestJS : guard, `@Roles`, `@CurrentUser`, `/api/v1/identity/me` | toutes les équipes backend |
| `@estin/identity-accounts` | NestJS : API `/api/v1/identity/accounts` (A1-02) | P3 (API hôte) |
| `@estin/identity-web` | Next.js : connexion OIDC, session, proxy, composants, pages d'administration | P3 (coque) |

Personne d'autre que Keycloak ne stocke de mot de passe (principe « une seule source de vérité »).

## 2. Parcours de connexion (A1-01)

1. L'utilisateur saisit son adresse sur `/connexion` (formulaire `LoginForm`).
2. `POST /connexion/demarrer` : **le serveur** vérifie l'adresse. Hors `@estin.dz` →
   retour sur `/connexion?erreur=domain` (« Seules les adresses @estin.dz sont acceptées. »),
   sans contacter Keycloak.
3. Sinon : redirection vers Keycloak (code d'autorisation + PKCE S256, `state`, `nonce`,
   adresse pré-remplie). La demande en cours est gardée 10 min dans un cookie chiffré.
4. L'utilisateur saisit son mot de passe **chez Keycloak** (thème `estin`) :
   - identifiants faux, adresse inconnue, compte bloqué temporairement →
     « Adresse électronique ou mot de passe invalide. » (aucun indice) ;
   - compte désactivé → « Ce compte est désactivé. Contactez l'administration de l'ESTIN. »

   Sur cette même page, « Mot de passe oublié ? » ouvre la réinitialisation par courriel (§7A).
5. `GET /connexion/retour` : échange du code, vérification du jeton d'identité (`openid-client`)
   puis du jeton d'accès (contrat P1 : signature, `iss`, `aud`, `person_id`…). La session
   (jetons + utilisateur) est chiffrée dans les cookies `estin_session.0`, `.1`… (`HttpOnly`,
   `SameSite=Lax`, `Secure` en HTTPS). Redirection vers la page demandée, sinon `/espace`.
   Pour les rôles sensibles (`administration`, `department-head`), une étape OTP s'intercale
   entre le mot de passe et cette redirection ; voir §10.
6. `/espace` affiche le nom, l'adresse, l'identifiant et les rôles (`AccountHome`).

**Déconnexion** : `POST /deconnexion` (bouton `LogoutButton`). Révoque le jeton de
rafraîchissement, efface les cookies, termine la session Keycloak, revient sur `/`. Un `GET`
reçoit 405 ; un formulaire d'un autre site (en-tête `Origin` étranger) reçoit 403.

**Pages protégées** : le proxy Next.js est « fermé par défaut » ; seuls `/`, `/connexion/*`,
`/deconnexion` et les fichiers techniques sont publics. Sans session → redirection vers
`/connexion?retour=…` ; une requête qui attend du JSON reçoit **401** `AUTH_TOKEN_MISSING`.
Les API (`/api/*`) sont protégées par le guard NestJS (401 sans jeton, 403 sans rôle).

**Durées** : jeton d'accès 5 min, renouvelé automatiquement par le proxy ; session Keycloak
1 h d'inactivité, 10 h au maximum. Si Keycloak refuse le renouvellement (déconnexion ailleurs,
compte désactivé), la session est effacée → `/connexion?erreur=session-ended`.

**Anti force brute** (realm) : après 5 échecs, blocage de 1 min, doublé à chaque nouvel échec
jusqu'à 15 min ; remise à zéro après 12 h sans échec ; jamais de blocage définitif (pas de
déni de service sur un compte). Le message affiché reste le message générique.

## 3. Démarrer en local

Prérequis : Node.js 24, pnpm 12, Docker (pour Keycloak).

```bash
pnpm install
# Keycloak + PostgreSQL + Caddy (Docker Compose de P3, monte le realm de P1) :
docker compose -f platform/shell/infra/docker-compose.yml up -d
# Secret de chiffrement des cookies de session (jamais commité) :
export IDENTITY_SESSION_SECRET="$(openssl rand -base64 32)"
pnpm dev     # coque :3000, API :3333
```

Puis ouvrir http://localhost:3000/connexion.

> **État au Sprint 1** : le branchement dans la coque (routes, proxy, page `/espace`) et le
> montage du thème dans Docker Compose sont demandés à P3 (voir §6 et `interfaces.md`).
> Le Docker Compose de bout en bout (avec la coque et l'API en conteneurs) est reporté.

| Variable | Défaut | Utilisée par |
|---|---|---|
| `IDENTITY_ISSUER_URL` | `http://localhost:8080/realms/estin` (obligatoire en production) | coque, API |
| `IDENTITY_AUDIENCE` | `estin-api` | coque, API |
| `IDENTITY_JWKS_URL` | `<émetteur>/protocol/openid-connect/certs` | API |
| `IDENTITY_WEB_CLIENT_ID` | `estin-shell` | coque |
| `IDENTITY_WEB_BASE_URL` | `http://localhost:3000` (obligatoire en production) | coque |
| `IDENTITY_SESSION_SECRET` | **aucun, obligatoire** (32 caractères min.) | coque |
| `IDENTITY_API_URL` | `http://localhost:3333/api/v1` | coque (pages d'administration) |
| `IDENTITY_ADMIN_CLIENT_SECRET` | **aucun** ; sans lui, `/identity/accounts` répond 503 | API (copié depuis Keycloak) |
| `IDENTITY_KEYCLOAK_URL`, `IDENTITY_REALM` | déduits de `IDENTITY_ISSUER_URL` | API |
| `IDENTITY_ADMIN_CLIENT_ID` | `estin-identity-admin` | API |
| `CORE_DATA_API_URL` | `http://localhost:4011/api/v1` | API (contrôles de département A1-03 auprès de P2) |

## 4. Comptes de développement

**Développement et staging uniquement. Mot de passe de tous les comptes : `estin-dev`.**
Ce mot de passe est public ; il n'existe dans aucune configuration de production.
Adresse de connexion : `<identifiant>@estin.dz`. Détail : [comptes-de-test.md](comptes-de-test.md).

| Adresse | Rôles | Pour tester |
|---|---|---|
| `adm-0001@estin.dz` | `administration` | administrateur (gestion des comptes, A1-02) |
| `ens-0010@estin.dz` | `teacher` | enseignant |
| `ens-0009@estin.dz` | `teacher`, `department-head` | chef de département |
| `etu-0083@estin.dz` | `student` | étudiant |
| `tst-0001@estin.dz` | — | aucun rôle : 403 partout sauf `/me` |
| `tst-0002@estin.dz` | `student`, **compte désactivé** | message « compte désactivé » |

Les adresses sont construites sur l'identifiant (`etu-0083@estin.dz`) : on n'invente pas
d'adresse « prénom.nom@estin.dz » qui pourrait appartenir à une vraie personne (loi 18-07).

## 5. Intégrer un module : vérifier le jeton et lire l'utilisateur

Votre module ne décode jamais le jeton : l'application hôte enregistre le guard de P1, vous
déclarez seulement qui a le droit d'appeler chaque route.

```ts
import { Controller, Get } from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';

@Controller('internships/offers')
export class OffersController {
  @Roles('student', 'teacher')
  @Get('mine')
  mine(@CurrentUser() user: AuthenticatedUser) {
    // user.personId  → 'etu-0083'           (clé à stocker, jamais `sub`)
    // user.email     → 'etu-0083@estin.dz'  (affichage uniquement)
    // user.roles     → ['student']
    // user.departmentId → 'dep-0002' ou null
    return this.offers.findFor(user.personId);
  }
}
```

| Cas | Réponse |
|---|---|
| Pas d'en-tête `Authorization: Bearer` | 401 `AUTH_TOKEN_MISSING` |
| Jeton falsifié, autre émetteur, autre audience | 401 `AUTH_TOKEN_INVALID` |
| Jeton expiré | 401 `AUTH_TOKEN_EXPIRED` |
| Jeton valide, aucun rôle de `@Roles(...)` | 403 `AUTH_FORBIDDEN` |
| Route sans annotation | 403 (fermé par défaut) |

Tests d'intégration sans Keycloak : `createTestTokenIssuer()` de `@estin/identity-auth/testing`
(voir [le README du paquet](../auth/README.md)). Contrat complet : [format-jwt.md](format-jwt.md),
OpenAPI : [contracts/identity.openapi.yaml](../contracts/identity.openapi.yaml).

**Hors NestJS** (script, autre service) : vérifier le jeton avec les clés publiques
`<émetteur>/protocol/openid-connect/certs` (RS256), puis `iss`, `aud` contient `estin-api`,
`typ = Bearer`, `exp` ; lire `person_id`, `roles`, `department_id`, `email`. `TokenVerifier`
de `@estin/identity-core` fait exactement cela.

## 6. Branchement dans la coque (P3)

`@estin/identity-web` fournit tout le code ; la coque n'écrit que ces quelques fichiers.

```ts
// platform/shell/web/src/app/connexion/demarrer/route.ts
import { identityRoutes } from '@estin/identity-web/next';
export const { GET, POST } = identityRoutes.login;

// platform/shell/web/src/app/connexion/retour/route.ts
export const { GET } = identityRoutes.callback;

// platform/shell/web/src/app/deconnexion/route.ts
export const { POST } = identityRoutes.logout;

// platform/shell/web/src/proxy.ts  (Next 16 : ex-middleware, environnement Node.js)
import { createIdentityProxy } from '@estin/identity-web/next';
export const proxy = createIdentityProxy();
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
```

```tsx
// platform/shell/web/src/app/(portail)/connexion/page.tsx
import { LoginForm } from '@estin/identity-web/components';
export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { erreur, retour } = await searchParams;
  return <LoginForm error={erreur} returnTo={retour} />;
}

// platform/shell/web/src/app/(coque)/espace/page.tsx
import { requireUser } from '@estin/identity-web/next';
import { AccountHome } from '@estin/identity-web/components';
export default async function EspacePage() {
  return <AccountHome user={await requireUser('/espace')} />;
}
```

Appeler l'API depuis le serveur de la coque : `Authorization: Bearer ${await getAccessToken()}`.
Le jeton n'est jamais envoyé au navigateur.

Keycloak : monter `platform/identity/keycloak/themes/` sur `/opt/keycloak/themes` (thème `estin`).
Sans ce montage, Keycloak utilise son thème par défaut (messages en anglais) : tout fonctionne,
seuls les textes diffèrent.

## 7. Gestion des comptes par un administrateur (A1-02)

Réservée au rôle `administration` (`ACCOUNT_MANAGER_ROLES`) :
- API : 403 `AUTH_FORBIDDEN` pour tout autre rôle, 401 sans jeton ;
- pages `/administration/*` : 403 « Accès refusé » rendu par le proxy de la coque.

| Méthode et chemin (`/api/v1`) | Effet |
|---|---|
| `GET /identity/accounts?q=&page=&pageSize=` | Liste paginée (20 par défaut, 100 max), recherche dans nom, prénom, adresse |
| `POST /identity/accounts` | Crée un compte actif + mot de passe provisoire (renvoyé une fois) |
| `GET /identity/accounts/{personId}` | Lit un compte |
| `PATCH /identity/accounts/{personId}` | Modifie `firstName`, `lastName`, `email`, `role` ; `enabled: false/true` désactive/réactive |

Contrat : [identity.openapi.yaml](../contracts/identity.openapi.yaml). Il n'y a **pas de
suppression** : un compte se désactive.

**Choix du mot de passe : mot de passe provisoire** (ADR-0006). À la création, l'API génère
16 caractères aléatoires (générateur cryptographique, sans caractères ambigus), les pose dans
Keycloak comme mot de passe *temporaire* et les renvoie **une seule fois**. L'administrateur les
communique à la personne ; à la première connexion, Keycloak impose d'en choisir un nouveau
(8 caractères minimum, différent de l'identifiant et de l'adresse). Le mot de passe provisoire
n'est ni journalisé, ni stocké par P1, ni placé dans une adresse. Le lien « choisir mon mot de
passe » par courriel relève d'A1-04.

**Règles** :
- adresse `@estin.dz` obligatoire et unique (422 / 409 `RESOURCE_CONFLICT` + `detail.field`) ;
- identifiant `etu-`/`ens-`/`adm-` + 4 chiffres, celui du référentiel de P2 (unique, non modifiable) ;
- rôles : la gestion complète se fait via `PUT /identity/accounts/{personId}/roles` (A1-03, voir
  [A1-roles.md](A1-roles.md)) ; le champ historique `role` de `PATCH` reste accepté et passe par le
  même service ; un changement de rôle conserve `department-head` et `teacher` ;
- désactivation : compte refusé à la connexion (message explicite), **toutes ses sessions sont
  fermées** ; le jeton d'accès déjà émis expire en 5 min au plus ; réactivation possible ;
- un administrateur ne peut ni désactiver son propre compte (409
  `IDENTITY_ACCOUNT_SELF_DEACTIVATION`) ni se retirer le rôle d'administration (409
  `IDENTITY_ACCOUNT_SELF_DEMOTION`).

**Journal** : chaque création, modification, désactivation ou réactivation écrit une ligne :

```text
[IdentityAccountsAudit] {"action":"account.deactivated","actor":"adm-0001","target":"etu-0083","changes":{"enabled":{"from":true,"to":false}},"at":"2026-11-29T10:12:03.120Z","requestId":"9f1c…"}
```

Depuis A1-06, le journal est aussi persisté dans la table dédiée du schéma `identity_audit`
et consultable via `GET /api/v1/identity/audit-events` (`administration` seulement) :
voir [A1-audit.md](A1-audit.md). Sans magasin branché, seule la ligne de journal ci-dessus
est écrite et la consultation répond 503.

**Keycloak** : l'API utilise le compte de service du client confidentiel `estin-identity-admin`
(droits `view-users`, `query-users`, `manage-users` seulement). Le realm ne contient pas son
secret : Keycloak en génère un à l'import. Pour activer l'API des comptes, le copier depuis la
console d'administration (Clients → `estin-identity-admin` → Credentials) dans
`IDENTITY_ADMIN_CLIENT_SECRET` de l'API hôte (jamais commité). Sans cette variable, la connexion
fonctionne et `/identity/accounts` répond 503.

**Branchement (P3)** — API hôte :

```ts
import { IdentityApiModule, IdentityAuthModule } from '@estin/identity-auth';
import { IdentityAccountsModule } from '@estin/identity-accounts';

@Module({ imports: [IdentityAuthModule.forRoot(), IdentityApiModule, IdentityAccountsModule.forRoot(), ...BUSINESS_MODULES] })
export class AppModule {}
```

Coque (`@estin/identity-web/admin`, composants serveur + actions serveur ; le jeton ne quitte
jamais le serveur) :

```tsx
// app/(coque)/administration/comptes/page.tsx
import { AccountsPage } from '@estin/identity-web/admin';
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  return <AccountsPage searchParams={await searchParams} />;
}
// app/(coque)/administration/comptes/nouveau/page.tsx
import { NewAccountPage } from '@estin/identity-web/admin';
export default NewAccountPage;
// app/(coque)/administration/comptes/[personId]/page.tsx
import { EditAccountPage } from '@estin/identity-web/admin';
export default async function Page({ params }: { params: Promise<{ personId: string }> }) {
  return <EditAccountPage personId={(await params).personId} />;
}
```

Tests d'intégration d'une équipe qui consomme l'API : `InMemoryAccountDirectory` de
`@estin/identity-accounts/testing` remplace Keycloak (`IdentityAccountsModule.forRoot({ directory })`).

## 7A. Réinitialisation du mot de passe (A1-04)

Flux **natif Keycloak** : aucun endpoint P1, aucun mot de passe ne transite par la coque ni par nos
API (ADR-0005, ADR-0006). Le realm `estin` est généré avec `resetPasswordAllowed: true` ; le lien
« Mot de passe oublié ? » apparaît alors sur la page de connexion Keycloak (thème `estin`).

1. L'utilisateur a oublié son mot de passe : il saisit son adresse sur `/connexion`, puis choisit
   « Mot de passe oublié ? » sur la page Keycloak.
2. Il saisit son adresse `@estin.dz` (page du thème : « si un compte existe, vous recevrez un
   courriel… »). La confirmation affichée est **la même** si l'adresse est inconnue.
3. Keycloak envoie le courriel « Réinitialiser le mot de passe » (depuis `no-reply@estin.dz`)
   avec un lien à usage unique, valable jusqu'à expiration indiquée dans le message.
4. Le lien ouvre « Choisissez un nouveau mot de passe » : la politique du realm s'applique
   (8 caractères minimum, différent de l'identifiant et de l'adresse). La case
   « Se déconnecter des autres appareils » ferme les autres sessions si elle est cochée.
5. L'utilisateur se connecte avec le nouveau mot de passe ; l'ancien est refusé.

**SMTP du realm.** Le JSON généré contient une configuration **de développement uniquement** :
hôte `mailpit`, port `1025`, sans authentification ni TLS. Mailpit (service du Docker Compose de
P3, demandé dans `interfaces.md`) capture les courriels des adresses fictives `@estin.dz`
(loi 18-07 : aucun envoi réel en développement). En staging, reconfigurer le SMTP dans la console
Keycloak (Realm settings → SMTP) avec le relais fourni par l'infra ESTIN — identifiants jamais
commités. Attention : `--import-realm` n'importe le realm que s'il n'existe pas déjà ; un realm de
staging existant doit donc être mis à jour dans la console (activer *Reset password allowed* +
SMTP), le JSON commité ne suffit pas.

**Sécurité vérifiée sur Keycloak réel (§9)** : adresse inconnue → aucun courriel, même page de
confirmation (pas d'énumération) ; compte désactivé (`tst-0002`) → aucun courriel ; lien expiré ou
réutilisé → refusé par Keycloak.

## 8. Tests

```bash
(cd platform/identity/core && npm test)   # règle @estin.dz
(cd platform/identity/auth && npm test)   # guard, 401/403, comptes de test ↔ realm
(cd platform/identity/accounts && npm test) # API des comptes (Supertest) + client Keycloak (faux Keycloak)
(cd platform/identity/web  && npm test)   # parcours OIDC complet contre un faux Keycloak, pages d'administration
```

Le faux Keycloak (`web/src/testing/fake-keycloak.ts`) est un vrai serveur HTTP local : la
bibliothèque `openid-client` y exécute la découverte, PKCE, la vérification du jeton
d'identité, le renouvellement et la révocation, comme en production.

| Critère A1-01 | Vérifié par |
|---|---|
| Connexion avec un compte @estin.dz → espace avec nom, adresse, rôles | `web` : « ouvre une session… » ; `components.spec` |
| Domaine refusé côté serveur, message clair | `core` : `checkEstinEmail` ; `web` : « refuse côté serveur… » ; realm : validateur du profil |
| Mauvais mot de passe → message générique | thème `estin` (`invalidUserMessage`) — vérification manuelle, §8 |
| Compte désactivé → message explicite | thème (`accountDisabledMessage`) ; `web` : « un compte désactivé n'obtient pas de session » |
| Déconnexion qui invalide la session | `web` : « révoque le jeton… », rejouer l'ancien cookie échoue |
| Pages → redirection, API → 401 | `web` : « sans session… » ; `auth` : tests du guard |
| Jeton standard + guard réutilisable + doc | `@estin/identity-auth`, §5 |
| Comptes de développement documentés | §4 ; `auth` : TEST_ACCOUNTS ↔ realm |
| Anti force brute | realm (`bruteForceProtected`) — vérification manuelle, §9 |

| Critère A1-02 | Vérifié par |
|---|---|
| Administrateurs seulement (UI et API), sinon 403 | `accounts.api.spec` : 401/403 sur chaque route pour 4 rôles ; `admin.spec` : règles du proxy, 403 |
| Liste avec recherche et pagination | `accounts.api.spec` « liste et recherche » ; `keycloak-account-directory.spec` (compte de service exclu) ; `admin.spec` (pagination) |
| Création : nom, prénom, adresse @estin.dz unique, rôle | `account-validation.spec` ; `accounts.api.spec` « création » (422, 409) |
| Mot de passe à choisir à la première connexion | `keycloak-account-directory.spec` (mot de passe `temporary`, `UPDATE_PASSWORD`) ; `temporary-password` |
| Modification du nom et du rôle ; adresse @estin.dz et unique | `accounts.api.spec` « modification » |
| Désactivation / réactivation sans suppression, sessions fermées | `accounts.api.spec` (fin de session, `DELETE` → 404) ; `keycloak-account-directory.spec` (`/logout`) ; `identity-web.spec` (renouvellement refusé) |
| Pas d'auto-désactivation | `accounts.api.spec` (409) ; `admin.spec` (bouton désactivé) |
| Journal qui / quoi / quand | `accounts.api.spec` : action, auteur, cible, avant/après, `requestId`, jamais le mot de passe |

| Critère A1-08 | Vérifié par |
|---|---|
| TOTP obligatoire au prochain login pour `administration` et `department-head` | `mfa-realm.spec` (flux et conditions) ; vérification manuelle sur Keycloak 26.8.1 §10 |
| Enrôlement automatique d'un compte créé ou promu plus tard | flux conditionné par rôle, sans `requiredActions` par utilisateur ; §10 scénario 4 |
| 2FA par défaut conservée, pas de double demande pour deux rôles | `mfa-realm.spec` (conditions `not-executed`) |
| Non-régression des autres rôles et de `estin-dev-cli` | `mfa-realm.spec` ; vérification manuelle §10 scénarios 3 et 6 |
| Écrans et erreurs en français | `mfa-realm.spec` (clés du thème) ; vérification manuelle §10 scénario 2 |

| Critère A1-04 | Vérifié par |
|---|---|
| « Mot de passe oublié ? » sur la page Keycloak, parcours complet jusqu'à la connexion | vérification manuelle sur Keycloak réel + Mailpit, §9 (le flux est interne à Keycloak : ni le faux Keycloak ni la CI ne le simulent) |
| Adresse inconnue → aucun courriel, même confirmation (anti-énumération) | vérification manuelle, §9 |
| Compte désactivé → aucun courriel de réinitialisation | vérification manuelle (`tst-0002`), §9 |
| Realm généré : `resetPasswordAllowed`, SMTP dev sans secret | `generate-realm.mjs` relu + régénération sans diff parasite ; `auth` : TEST_ACCOUNTS ↔ realm |

## 9. Vérification manuelle avec Keycloak

Les comportements portés par Keycloak lui-même (mot de passe, blocage, messages du thème) ne
sont pas couverts par la CI tant que le Docker Compose de bout en bout est reporté. Avec
Keycloak démarré (`docker compose … up -d`) :

```bash
TOKEN_URL=http://localhost:8080/realms/estin/protocol/openid-connect/token
# Bon mot de passe → access_token
curl -s $TOKEN_URL -d grant_type=password -d client_id=estin-dev-cli -d username=etu-0083@estin.dz -d password=estin-dev
# Mauvais mot de passe → {"error":"invalid_grant","error_description":"Invalid user credentials"}
curl -s $TOKEN_URL -d grant_type=password -d client_id=estin-dev-cli -d username=etu-0083@estin.dz -d password=faux
# Compte désactivé → {"error":"invalid_grant","error_description":"Account disabled"}
curl -s $TOKEN_URL -d grant_type=password -d client_id=estin-dev-cli -d username=tst-0002@estin.dz -d password=estin-dev
# 6 mauvais essais puis le bon mot de passe → refusé pendant 1 min (blocage temporaire)

# A1-02 : jeton administrateur puis API des comptes (API hôte démarrée, IDENTITY_ADMIN_CLIENT_SECRET défini)
ADMIN=$(curl -s $TOKEN_URL -d grant_type=password -d client_id=estin-dev-cli -d username=adm-0001@estin.dz -d password=estin-dev | sed -E 's/.*"access_token":"([^"]+)".*/\1/')
curl -s -H "Authorization: Bearer $ADMIN" 'http://localhost:3333/api/v1/identity/accounts?q=ouali'
curl -s -X PATCH -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' -d '{"enabled":false}' http://localhost:3333/api/v1/identity/accounts/etu-0083
```

**A1-04 (réinitialisation par courriel)** — prérequis : Mailpit joignable par Keycloak sous le nom
`mailpit` (service Compose de P3 ; sans lui, l'envoi du courriel échoue mais les pages du flux
s'affichent). Dans le navigateur : `/connexion` → saisir une adresse `@estin.dz` → sur la page
Keycloak, « Mot de passe oublié ? » → saisir l'adresse → lire le courriel dans l'interface Mailpit
(`http://localhost:8025`) → cliquer le lien → choisir un nouveau mot de passe → se connecter.
Contrôles : adresse inconnue et compte désactivé `tst-0002` → même page de confirmation, **aucun**
courriel dans Mailpit ; ancien mot de passe refusé au `curl` ci-dessus, nouveau accepté ; rejeu du
même lien → refusé. En staging, mêmes contrôles après configuration du SMTP réel (§7A).

## 10. Double authentification TOTP (A1-08)

Les rôles sensibles `administration` et `department-head` doivent utiliser une application
d'authentification (TOTP) à chaque connexion navigateur. La décision et ses limites sont dans
[ADR-0010](../../../docs/adr/0010-double-authentification.md) (Proposé) ; le contenu du realm est
décrit dans [keycloak/README.md](../keycloak/README.md).

**Politique** :

- facteur unique : TOTP natif Keycloak (application d'authentification) ; 6 chiffres, SHA-1,
  30 s, fenêtre de tolérance 1, code non réutilisable ;
- rôles concernés : `administration` et `department-head` (rôles client `estin-api`) ;
- obligatoire **au prochain login navigateur**, sans période de grâce : un compte sans facteur
  est enrôlé avant d'atteindre la coque ; les autres rôles ne voient aucune étape
  supplémentaire (l'OTP reste optionnel s'ils l'ont déjà configuré) ;
- aucune action requise stockée par utilisateur : l'obligation est **portée par le rôle** dans
  le flux `browser-estin-mfa`. Un compte créé avec un rôle sensible (A1-02) ou promu plus tard
  (A1-03) est donc soumis automatiquement au prochain login ;
- récupération : un administrateur supprime le credential OTP du compte dans la console
  Keycloak (Users → compte → Credentials → OTP → Delete) ; le login navigateur suivant réimpose
  l'enrôlement. Pas de code de secours ni de récupération par courriel dans cette version.

**Fonctionnement** (realm généré par `keycloak/generate-realm.mjs`) :

- flux navigateur `browser-estin-mfa` lié au realm (`browserFlow`), composé de `Cookie`,
  `Identity Provider Redirector` et du sous-flux `browser-estin-mfa forms` ;
- dans `forms`, après `Username Password Form` :
  1. `browser-estin-mfa Browser - Conditional 2FA` : `Condition - user configured` +
     `OTP Form` pour les utilisateurs qui ont déjà un facteur (comportement Keycloak par
     défaut) ;
  2. `browser-estin-mfa MFA administration` : `Condition - user role`
     (`condUserRole = estin-api.administration`) + `Condition - sub-flow executed` (2FA par
     défaut `not-executed`) + `OTP Form` en `REQUIRED` ;
  3. `browser-estin-mfa MFA department-head` : même montage pour
     `estin-api.department-head`, avec en plus `not-executed` sur le sous-flux administration
     pour ne demander qu'une fois l'OTP à un compte qui cumule les deux rôles ;
- quand `OTP Form` est `REQUIRED` et que le compte n'a pas encore de credential OTP, Keycloak
  déclenche l'action requise `CONFIGURE_TOTP` (page `login-config-totp.ftl` du thème `estin`),
  puis termine la connexion ;
- le flux `direct grant` du realm reste inchangé ; seul le client de développement
  `estin-dev-cli` reçoit un flux dédié `estin-dev-cli-direct-grant`
  (`authenticationFlowBindingOverrides.direct_grant`) sans OTP, pour que les scripts et tests
  `curl` gardent le mot de passe seul. Ce client n'existe qu'en développement et staging.

**Thème** : `keycloak/themes/estin/login/messages/messages_fr.properties` traduit les pages
OTP natives (saisie et configuration : titres, étapes, libellés, `Code de vérification invalide.`).
Aucun template FTL n'est modifié.

**Vérification manuelle sur Keycloak réel 26.8.1** (Docker Compose de P3 ou conteneur de
[keycloak/README.md](../keycloak/README.md)) :

1. Se connecter par la coque (`http://localhost:3000/connexion`) avec `adm-0001@estin.dz` ou
   `ens-0009@estin.dz` / `estin-dev` : la page française de configuration d'application
   d'authentification apparaît (QR code ou clé manuelle) ; saisir le code affiché par
   l'application → `/espace`.
2. Se déconnecter puis se reconnecter avec le même compte : la page demande le code à
   6 chiffres ; un mauvais code affiche « Code de vérification invalide. ».
3. `etu-0083@estin.dz` ou `ens-0010@estin.dz` / `estin-dev` : connexion directe sans OTP.
4. Créer un compte via l'API des comptes (ou promouvoir un compte via A1-03) avec un rôle
   sensible : le prochain login navigateur impose l'enrôlement sans configuration
   supplémentaire.
5. Récupération : dans la console Keycloak (`admin`/`admin`), supprimer le credential OTP du
   compte ; le login navigateur suivant réimpose l'enrôlement.
6. `estin-dev-cli` : le `curl` de §9 avec `adm-0001@estin.dz` ou `ens-0009@estin.dz` continue de
   renvoyer un `access_token` sans OTP (développement/staging uniquement).
7. Un code TOTP déjà utilisé pour l'enrôlement n'est pas réutilisable dans la même fenêtre de
   30 s (`otpPolicyCodeReusable: false`) : attendre la fenêtre suivante pour un test manuel.

Le test `platform/identity/auth/src/testing/mfa-realm.spec.ts` vérifie automatiquement la
structure du flux, les rôles, la politique OTP et les messages français.

## 11. Limites connues

- Sur la page de Keycloak, l'identifiant interne (`etu-0083`) est encore accepté à la place de
  l'adresse : seul un authentificateur Keycloak en Java le fermerait (ADR-0005, option 4).
- Une adresse hors `@estin.dz` retapée directement sur la page de Keycloak reçoit le message
  générique (aucun compte ne peut avoir une telle adresse) et non le message de domaine.
- Après désactivation d'un compte, un jeton d'accès déjà émis reste valable 5 min au plus.
- Les droits du compte de service n'ont pas encore été vérifiés sur un Keycloak réel.
- La liste interroge les rôles compte par compte (au plus 100 appels à Keycloak par page) ;
  suffisant pour quelques milliers de comptes, à revoir si nécessaire.
- Double authentification (A1-08) : les sessions SSO ouvertes avant l'activation restent valides
  jusqu'à leur expiration (1 h d'inactivité, 10 h au maximum) ; en développement, le realm est
  réimporté à chaque démarrage. Pas de code de secours ni de récupération par courriel :
  récupération par un administrateur uniquement. Le contournement `estin-dev-cli` est réservé au
  développement/staging. La réinitialisation de mot de passe (A1-04) est active
  (`resetPasswordAllowed: true`) ; le login navigateur suivant reste soumis à la 2FA pour les
  rôles sensibles.
- A1-04 : tant que P3 n'ajoute pas Mailpit au Compose de dev et que l'infra n'a pas configuré le
  SMTP de staging (§7A), le courriel de réinitialisation ne peut pas être reçu — les pages du flux
  fonctionnent, la réception dépend de ces deux livrables externes.

Hors périmètre, prévus sans réécriture : SSO entre modules (A1-07, même realm), double
authentification (A1-08, flux Keycloak). Le journal d'audit complet est livré par A1-06
(voir [A1-audit.md](A1-audit.md)).
