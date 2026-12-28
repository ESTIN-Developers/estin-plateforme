# ADR-0011 — Déploiement de staging

- **Statut** : Proposé
- **Date** : 2026-12-22
- **Proposé par** : P3 — Coque et DevOps
- **Équipes impactées** : P1 (realm et accès), P2 (service du référentiel et migrations), DSI (VM, secrets, réseau), P3 (images, Compose, workflow)

## Contexte

L'ADR-0002 fixe la cible de staging : **une VM, Docker Compose** (application, PostgreSQL,
Keycloak, Caddy). Jusqu'ici le dépôt ne fournit que le Compose de développement, dans lequel les
applications tournent sur la machine et où le référentiel est représenté par un mock Prism.

Le staging doit désormais :

- exécuter les trois services réels : la coque Next.js (`@estin/shell-web`), l'API hôte NestJS
  (`@estin/shell-api`) et le service du référentiel NestJS + Prisma (`@estin/core-data-api`) ;
- être joignable par une seule adresse HTTPS, derrière Caddy, avec les routes définies par P1
  (`/api/v1/<module>/…`, `/auth/…`, le reste vers la coque) ;
- appliquer automatiquement les migrations Prisma sans rejouer le *seed* destructif ;
- être déployé depuis `main` par GitHub Actions, sans secret ni nom d'hôte réel dans le dépôt ;
- permettre un retour arrière rapide et un test de fumée après chaque déploiement.

## Options envisagées

1. **Construire les images sur la VM à chaque déploiement** — simple à première vue, mais exige
   Node, pnpm et un accès au registre npm sur la VM, allonge le déploiement et rend le résultat
   dépendant de l'état de la machine.
2. **Construire et publier les images en CI (GHCR), puis les tirer sur la VM** — images
   reproductibles, construites une seule fois par commit, identifiées par le SHA Git ; la VM n'a
   besoin que de Docker Compose et d'un accès en lecture au registre. Retour arrière = ancien tag.
3. **Kubernetes ou une plateforme managée** — hors du périmètre de l'ADR-0002 (une VM, Docker
   Compose) et disproportionné pour le staging.

## Décision

Option 2 : images multi-étapes construites et publiées par GitHub Actions, déployées par Docker
Compose sur la VM de staging.

### Images

- Trois Dockerfiles multi-étapes, contexte de build à la racine du dépôt :
  `platform/shell/web/Dockerfile`, `platform/shell/api/Dockerfile`,
  `platform/core-data/api/Dockerfile` (ce dernier reprend le brouillon de P2).
- Base commune `node:24.15.0-bookworm-slim`, alignée sur `.nvmrc` ; utilisateur non root `node` ;
  `HEALTHCHECK` natif Node (`fetch`) sur `/`, `/api/v1/shell/health` et
  `/api/v1/core-data/health`.
- Dépendances d'exécution isolées par `pnpm --filter <paquet> deploy --prod` ; le code source et
  les outils de développement ne sont pas recopiés dans l'image finale.
- L'image `core-data-api` embarque la CLI Prisma 7.10.1 (même version que le verrou), le schéma,
  `prisma.config.ts`, les données fictives et `scripts/seed.mjs`, afin que le service one-shot de
  migration et le profil facultatif de *seed* réutilisent exactement la même image que le service.
- Chaque Dockerfile possède son `Dockerfile.dockerignore` (convention BuildKit).

### Publication et déploiement

- Workflow `.github/workflows/deploy-staging.yml` déclenché sur `push` vers `main` et
  `workflow_dispatch` ; permissions minimales (`contents: read` au niveau global,
  `packages: write` uniquement pour la construction), actions épinglées à une version.
- Trois images poussées vers GHCR : `ghcr.io/<owner>/estin-shell-web`,
  `estin-shell-api`, `estin-core-data-api`, **taguées par le SHA du commit**.
- Le déploiement sur la VM est conditionné à `vars.STAGING_ENABLED == 'true'`. Sinon, une étape
  journalise un message explicite et toutes les étapes suivantes sont sautées.
- La VM fournit un dossier de déploiement contenant `staging.env` (non versionné) et les fichiers
  Keycloak (realm et thème). Le workflow y copie `docker-compose.staging.yml`, se connecte en SSH
  avec une clé dédiée et exécute `docker compose pull` puis `docker compose up -d --remove-orphans`
  en surchargeant les références d'images et le tag par le SHA courant.
- Un smoke test sur `vars.STAGING_URL` vérifie le portail (`/`), la découverte OIDC
  (`/auth/realms/<realm>/.well-known/openid-configuration`) et
  `GET /api/v1/core-data/health`.

### Compose de staging

`platform/shell/infra/docker-compose.staging.yml` remplace le Compose de développement pour le
staging. Toutes les valeurs (images, adresse publique, secrets, identifiants, chemins Keycloak,
journaux) proviennent de variables d'environnement ou de `staging.env` ; le modèle
`staging.env.example` ne contient que des valeurs fictives ou des marqueurs.

| Service | Rôle | Exposition |
|---|---|---|
| `postgres` | PostgreSQL 18.6, volume `postgres-data` | interne uniquement |
| `keycloak` | Keycloak 26.8.1, mode `start --import-realm`, thème et realm montés, volume `keycloak-data` | interne uniquement, via Caddy `/auth/*` |
| `core-data-migrate` | one-shot `prisma migrate deploy` avant l'API du référentiel | aucun port |
| `core-data-api` | service du référentiel (P2) | interne, via Caddy `/api/v1/core-data/*` |
| `pfe-migrate`, `pfe-stages-migrate` | one-shot `prisma migrate deploy` des modules métier, image `shell-api` | aucun port |
| `shell-api` | API hôte (P3) et modules métier, volumes `pfe-files` et `pfe-stages-files` | interne, via Caddy `/api/*` |
| `shell-web` | coque Next.js (P3) | interne, via Caddy |
| `caddy` | passerelle HTTPS, ajout de `X-Request-Id` s'il est absent | ports 80 et 443 de la VM |
| `core-data-seed` | **profil `seed` optionnel**, désactivé par défaut | aucun port ; vide puis recharge les tables |

- `core-data-api` dépend de l'état sain de `postgres` et de la réussite de `core-data-migrate`
  (`service_completed_successfully`).
- Caddy route `/api/v1/core-data/*` directement vers `core-data-api`, `/api/*` vers `shell-api`,
  `/auth/*` vers Keycloak **sans retirer le préfixe** (`KC_HTTP_RELATIVE_PATH=/auth`), et tout le
  reste vers `shell-web`. Le certificat est obtenu automatiquement par Caddy à partir de
  `SITE_ADDRESS`.
- Keycloak utilise son adresse publique `${STAGING_PUBLIC_URL}/auth` comme `KC_HOSTNAME`, ce qui
  rend l'émetteur `OIDC` cohérent avec l'URL publique et les appels serveur passent par les
  adresses internes fournies par l'environnement (`KEYCLOAK_INTERNAL_URL`, `IDENTITY_JWKS_URL`).
- Le realm et le thème sont montés depuis les chemins fournis par la DSI ; `--import-realm`
  n'importe le realm que s'il n'existe pas encore. Le client `estin-shell` doit accepter l'URL
  publique de staging (redirections OIDC et origines web), demande portée dans
  `docs/coordination/interfaces.md`.
- Le *seed* n'est jamais lancé par défaut : le profil `seed` est explicite et son exécution
  **vide les tables** du référentiel avant de recharger les données fictives du dépôt.

### Secrets et configuration

Aucun secret, nom d'hôte réel ou IP réelle n'est stocké dans le dépôt. Les valeurs de staging sont
fournies par la DSI :

- variables et secrets GitHub Actions (`STAGING_URL`, `STAGING_ENABLED`, `STAGING_DEPLOY_DIR`,
  `STAGING_SSH_PORT`, `STAGING_KEYCLOAK_REALM`, `STAGING_SSH_HOST`, `STAGING_SSH_USER`,
  `STAGING_SSH_PRIVATE_KEY`, `STAGING_SSH_KNOWN_HOSTS`) ;
- fichier `staging.env` sur la VM (mots de passe PostgreSQL et Keycloak, secrets de session et de
  client d'administration, chemins Keycloak, journaux, références internes), à partir de
  `platform/shell/infra/staging.env.example`.

Les données manipulées restent exclusivement fictives (loi 18-07).

## Conséquences

- **P3** est propriétaire des Dockerfiles, du Compose de staging, du workflow de déploiement et de
  la documentation (`platform/shell/infra/README.md`, note de version). Toute évolution du socle
  s'accompagne d'une note de version et d'un exemple d'utilisation.
- **DSI** fournit la VM, le DNS et les ports 80/443, les secrets et variables GitHub, le fichier
  `staging.env`, les chemins des fichiers Keycloak et un accès en lecture à GHCR pour la VM. Les
  adresses réelles restent hors dépôt.
- **P1** doit configurer le realm `estin` de staging pour accepter l'URL publique (client
  `estin-shell` : redirections et origines), et le cas échéant son SMTP et son thème ; l'import
  initial ne met pas à jour un realm existant.
- **P2** conserve la propriété des migrations et du *seed* ; toute nouvelle migration est appliquée
  par `core-data-migrate` à chaque déploiement. Les migrations Prisma étant avant tout additives,
  un retour arrière d'image ne restaure pas automatiquement le schéma : vérifier la compatibilité
  ou restaurer une sauvegarde en cas de migration cassante.
- **Retour arrière** : relancer manuellement le déploiement avec l'ancien tag d'image
  (`STAGING_IMAGE_TAG=<SHA précédent>`) sur la VM ; les images restent disponibles dans GHCR.
- **Limites connues** : Keycloak utilise sa base embarquée persistée dans le volume `keycloak-data`
  (suffisant pour la recette staging ; une base dédiée serait à prévoir pour la production). Le
  staging reste un environnement de recette, pas une cible de production.
- L'ADR reste **Proposé** jusqu'à validation par le comité d'architecture.
