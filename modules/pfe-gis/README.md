# PFE (équipe GIS) (module `pfe-gis`)

- **Identifiant** : `pfe-gis` (dossier `modules/pfe-gis/`, page `/pfe-gis`)
- **Équipe** : Aymene CHAABNA, Mohammed SEMAI, Abderrahmene GAOUAOU, Mohamedouelhadjaymen BENFERHAT
- **Nature** : l'application de l'équipe (serveur Go, écrans React, base SQLite) et une page de la
  coque qui l'affiche

L'application est hébergée hors de la plateforme : <https://pfe-estin-production.up.railway.app>.

## Contenu

| Dossier | Paquet | Rôle |
|---|---|---|
| `frontend/` | `@estin/pfe-gis-frontend` | Entrée du menu et page qui affiche l'application dans un cadre |
| `app/backend/` | — | Application : API et règles métier (Go, Gin, SQLite) |
| `app/frontend/` | — | Application : écrans (React, Tailwind, Vite) |

`app/` n'est pas un paquet pnpm (exclu dans `pnpm-workspace.yaml`) : il se construit avec son
`Dockerfile` ou avec les commandes ci-dessous.

Le module n'a ni API ni base de données sur la plateforme : pas de contrat OpenAPI, pas de route
`/api/v1/pfe-gis`.

## Connexion

L'utilisateur se connecte une seule fois, à la plateforme. L'application est un client OIDC du realm
`estin` (`pfe-gis`, code d'autorisation + PKCE) :

1. la page ouvre `/sign-in/platform` de l'application dans le cadre ;
2. l'application interroge Keycloak avec `prompt=none` : la session SSO répond sans rien demander ;
3. le serveur Go échange le code, vérifie les jetons, puis ouvre l'espace de la personne.

Aucun jeton ne passe par la coque ni par le navigateur.

**À prévoir avant la mise en service** : le client `pfe-gis` dans le Keycloak de staging, et
`PLATFORM_ISSUER` dans l'hébergement de l'application. D'ici là, l'application montre sa propre page
de connexion. Si le navigateur bloque les cookies tiers, elle propose un nouvel onglet.

## Limites

Ce module est une connexion simple, pas une intégration complète. Il ne suit pas toutes les règles
du [cadre de travail](../../docs/cadre-de-travail.md) :

- **Accès** : la personne doit aussi figurer dans la liste de l'application.
- **Données** : l'application garde ses propres données ; elle ne lit pas le référentiel de P2.
- **Technologie et interface** : Go et React au lieu de NestJS et du design system ; écrans en anglais.
- **Disponibilité** : la page dépend de l'hébergement de l'application (Railway).

## Commandes

```bash
pnpm nx run-many -t lint test build -p @estin/pfe-gis-frontend
pnpm dev    # http://localhost:3000/pfe-gis
```

Lancer l'application en local (Go 1.25 et Node 24), puis la coque avec cette application :

```bash
(cd modules/pfe-gis/app/frontend && npm ci && npm run build)
(cd modules/pfe-gis/app/backend && PORT=8097 go run .)    # http://localhost:8097
NEXT_PUBLIC_PFE_GIS_URL=http://localhost:8097 pnpm dev
```

Pour activer la connexion de la plateforme, copier `google.example.json` vers `data/google.json`, y
lister les personnes, puis ajouter `PLATFORM_ISSUER=http://localhost:8080/realms/estin` et
`SITE_URL=http://localhost:8097`.

## Données

L'application en ligne est montrée avec des données fictives.
