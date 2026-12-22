# `@estin/identity-web`

Connexion à la plateforme pour la coque Next.js (P1 — Identité et accès, story A1-01).

- Flux OIDC **code d'autorisation + PKCE** auprès de Keycloak, exécuté par le serveur Next.js
  (`openid-client`) : le navigateur ne voit jamais les jetons.
- Adresse vérifiée **côté serveur** avant tout appel à Keycloak : uniquement `@estin.dz`.
- Session chiffrée (`jose`, A256GCM) dans des cookies `HttpOnly`, `SameSite=Lax`.
- Renouvellement du jeton d'accès (5 min) par le proxy ; session effacée si Keycloak refuse
  (déconnexion ailleurs, compte désactivé).
- Déconnexion : `POST`, révocation du jeton de rafraîchissement, fin de la session Keycloak.

| Export | Contenu |
|---|---|
| `@estin/identity-web/next` | `identityRoutes`, `createIdentityProxy`, `requireUser`, `getCurrentUser`, `getAccessToken` |
| `@estin/identity-web/components` | `LoginForm`, `AccountHome`, `LogoutButton` (composants serveur) |
| `@estin/identity-web` | `createIdentityWeb` (sans Next.js : `Request` → `Response`), configuration, utilitaires |

Branchement pas à pas et variables d'environnement : [docs/A1-auth.md §6](../docs/A1-auth.md#6-branchement-dans-la-coque-p3).
Décision : [ADR-0005](../../../docs/adr/0005-connexion-coque-oidc.md).

```bash
npm test   # parcours complet contre un faux Keycloak local (aucun Docker)
```
