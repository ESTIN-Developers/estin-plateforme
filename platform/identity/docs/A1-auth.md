# A1 — Authentification et comptes

- **Propriétaire** : P1 — Identité et accès
- **Stories** : A1-01 (connexion avec une adresse @estin.dz) — A1-02 (gestion des comptes) à venir
- **Décision** : [ADR-0005](../../../docs/adr/0005-connexion-coque-oidc.md) (Proposé), sur la base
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
| `@estin/identity-web` | Next.js : connexion OIDC, session, proxy, composants | P3 (coque) |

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
5. `GET /connexion/retour` : échange du code, vérification du jeton d'identité (`openid-client`)
   puis du jeton d'accès (contrat P1 : signature, `iss`, `aud`, `person_id`…). La session
   (jetons + utilisateur) est chiffrée dans les cookies `estin_session.0`, `.1`… (`HttpOnly`,
   `SameSite=Lax`, `Secure` en HTTPS). Redirection vers la page demandée, sinon `/espace`.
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

## 7. Tests

```bash
(cd platform/identity/core && npm test)   # règle @estin.dz
(cd platform/identity/auth && npm test)   # guard, 401/403, comptes de test ↔ realm
(cd platform/identity/web  && npm test)   # parcours OIDC complet contre un faux Keycloak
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
| Anti force brute | realm (`bruteForceProtected`) — vérification manuelle, §8 |

## 8. Vérification manuelle avec Keycloak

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
```

## 9. Limites connues

- Sur la page de Keycloak, l'identifiant interne (`etu-0083`) est encore accepté à la place de
  l'adresse : seul un authentificateur Keycloak en Java le fermerait (ADR-0005, option 4).
- Une adresse hors `@estin.dz` retapée directement sur la page de Keycloak reçoit le message
  générique (aucun compte ne peut avoir une telle adresse) et non le message de domaine.
- Après désactivation d'un compte, un jeton d'accès déjà émis reste valable 5 min au plus.

Hors périmètre, prévus sans réécriture : réinitialisation par courriel (A1-04, SMTP du realm),
matrice des permissions (A1-03), journal d'audit complet (A1-06), SSO entre modules (A1-07,
même realm), double authentification (A1-08, flux Keycloak).
