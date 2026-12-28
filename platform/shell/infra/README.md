# Environnement de développement (Docker Compose)

- **Propriétaire** : P3 — Coque et DevOps
- **Fichiers** : [`docker-compose.yml`](docker-compose.yml), [`caddy/Caddyfile`](caddy/Caddyfile), [`.env.example`](.env.example), [`docker-compose.staging.yml`](docker-compose.staging.yml), [`staging.env.example`](staging.env.example)

| Service | Image | Port local | Rôle |
|---|---|---|---|
| `postgres` | `postgres:18.6` | 5432 | Base de données (un schéma par module) — `estin` / `estin-dev` |
| `keycloak` | `quay.io/keycloak/keycloak:26.8.1` | 8080 | Faux serveur d'authentification, realm `estin` de P1 |
| `caddy` | `caddy:2.11.7` | 8000 | Passerelle : une seule adresse pour tout, comme sur staging |
| `core-data-mock` | `stoplight/prism:5.15.10` | 4010 | Mock du référentiel P2 (profil `referentiel`) |

Les applications ne tournent pas dans Docker en développement : `pnpm dev` lance la coque Next.js
(3000) et l'API NestJS hôte (3333) sur la machine, Caddy les rejoint via `host.docker.internal`.

## Démarrer

```bash
docker compose -f platform/shell/infra/docker-compose.yml up -d
docker compose -f platform/shell/infra/docker-compose.yml --profile referentiel up -d   # + mock P2
pnpm dev
```

Arrêter : `docker compose -f platform/shell/infra/docker-compose.yml down` (ajouter `-v` pour
effacer la base). Changer un port : copier `.env.example` en `.env` dans ce dossier.

## Routage de Caddy (http://localhost:8000)

| Chemin | Destination |
|---|---|
| `/api/v1/core-data/*` | mock Prism du référentiel (provisoire, tant que le noyau n'est pas dans l'API hôte) |
| `/api/*` | API NestJS hôte |
| `/auth/*` | Keycloak (préfixe retiré) |
| tout le reste | coque Next.js |

Caddy n'autorise rien et transmet `Authorization` tel quel ; il ajoute `X-Request-Id` s'il est
absent (repris par l'API dans ses journaux et ses erreurs `INTERNAL_ERROR`).

## Dépendances envers les autres équipes

| Équipe | Ce qui est monté | Chemin attendu | Si absent |
|---|---|---|---|
| P1 | Realm Keycloak de développement | `platform/identity/keycloak/import/` (`KEYCLOAK_IMPORT_DIR`) | `keycloak` refuse de démarrer (le dossier n'est jamais créé par Compose) |
| P2 | Contrat OpenAPI du référentiel | `platform/core-data/contracts/referentiel.openapi.yaml` (`CORE_DATA_CONTRACTS_DIR`) | `core-data-mock` refuse de démarrer |

L'émetteur des jetons est fixé à `http://localhost:8080/realms/estin` (`KC_HOSTNAME`), valeur
documentée par P1, que Keycloak soit appelé directement ou via Caddy.

## Staging

Le staging exécute les trois services réels dans Docker Compose, derrière une seule adresse HTTPS
(Caddy) : `@estin/shell-web`, `@estin/shell-api` et `@estin/core-data-api` (avec PostgreSQL et
Keycloak). Décision : [ADR-0013](../../../docs/adr/0013-deploiement-staging.md) (Proposé).

- **Fichiers** : [`docker-compose.staging.yml`](docker-compose.staging.yml),
  [`staging.env.example`](staging.env.example) (modèle, valeurs fictives),
  `.github/workflows/deploy-staging.yml` (workflow GitHub Actions).
- **Seule adresse publique** : `${STAGING_PUBLIC_URL}` (HTTPS) ; seuls les ports 80 et 443 de
  Caddy sont publiés sur la VM. PostgreSQL, Keycloak et les trois services applicatifs ne sont
  joignables que par le réseau interne de Compose.

### Accès et routage

| Chemin public | Destination | Remarque |
|---|---|---|
| `/` et tout le reste | `shell-web:3000` | portail et coque Next.js |
| `/api/v1/core-data/*` | `core-data-api:3333` | référentiel (P2), sans réécriture de chemin |
| `/api/*` | `shell-api:3333` | API hôte (P3) |
| `/auth/*` | `keycloak:8080` | pages de connexion et OIDC ; préfixe conservé (`KC_HTTP_RELATIVE_PATH=/auth`) |

Caddy ajoute `X-Request-Id` si l'en-tête est absent et transmet `Authorization` tel quel. Les
comptes et données de staging sont **fictifs** (loi 18-07) ; les comptes de test sont ceux de P1.
L'émetteur OIDC est `${STAGING_PUBLIC_URL}/auth/realms/${KEYCLOAK_REALM}` : les services
applicatifs le valident et joignent Keycloak en interne via `KEYCLOAK_INTERNAL_URL`.

### Ordre des services

1. `postgres` (volume `postgres-data`) ;
2. `keycloak` (volume `keycloak-data`, realm et thème montés depuis les chemins fournis par la DSI) ;
3. `core-data-migrate` : one-shot `prisma migrate deploy` uniquement, sans *seed* ;
4. `core-data-api` : démarre après la réussite de la migration ;
5. `pfe-migrate` et `pfe-stages-migrate` : one-shot `prisma migrate deploy` des modules métier, avec
   l'image `shell-api` ;
6. `shell-api` (volumes `pfe-files` et `pfe-stages-files`, à sauvegarder avec la base), puis
   `shell-web` ;
7. `caddy` : démarre quand les services applicatifs et Keycloak sont sains.

### Variables et secrets à fournir par la DSI

Aucune valeur réelle n'est dans le dépôt ; `staging.env.example` ne contient que des valeurs
fictives ou des marqueurs à remplacer.

| Où | Nom | Rôle |
|---|---|---|
| Variables GitHub Actions | `STAGING_ENABLED` | `true` pour autoriser le déploiement ; toute autre valeur (ou absence) saute le déploiement avec un message |
| Variables GitHub Actions | `STAGING_URL` | URL publique de staging, sans `/` final, pour le smoke test |
| Variables GitHub Actions | `STAGING_DEPLOY_DIR` | dossier de déploiement sur la VM (contenant `staging.env`, `docker-compose.staging.yml` et les fichiers Keycloak) |
| Variable GitHub Actions | `STAGING_SSH_PORT` | port SSH de la VM (défaut `22`) |
| Variable GitHub Actions | `STAGING_KEYCLOAK_REALM` | realm Keycloak à tester (défaut `estin`) |
| Secrets GitHub Actions | `STAGING_SSH_HOST`, `STAGING_SSH_USER`, `STAGING_SSH_PRIVATE_KEY`, `STAGING_SSH_KNOWN_HOSTS` | accès SSH en `BatchMode` avec vérification de l'empreinte de l'hôte |
| Fichier `staging.env` sur la VM (non versionné) | `STAGING_PUBLIC_URL`, `SITE_ADDRESS`, `STAGING_HTTP_PORT`, `STAGING_HTTPS_PORT` | adresse publique, adresse d'écoute Caddy (HTTPS automatique) et ports |
| Fichier `staging.env` | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | base PostgreSQL du référentiel ; mot de passe sans caractères spéciaux d'URL (ou encodé) |
| Fichier `staging.env` | `KEYCLOAK_ADMIN`, `KEYCLOAK_ADMIN_PASSWORD`, `KEYCLOAK_REALM`, `KEYCLOAK_INTERNAL_URL`, `KEYCLOAK_IMPORT_DIR`, `KEYCLOAK_THEME_DIR` | administration Keycloak, realm, adresse interne (`http://keycloak:8080/auth`), chemins du realm à importer et du thème sur la VM |
| Fichier `staging.env` | `IDENTITY_AUDIENCE`, `IDENTITY_WEB_CLIENT_ID`, `IDENTITY_SESSION_SECRET`, `IDENTITY_ADMIN_CLIENT_ID`, `IDENTITY_ADMIN_CLIENT_SECRET` | configuration P1 ; `IDENTITY_SESSION_SECRET` fait au moins 32 caractères ; le secret du client `estin-identity-admin` se copie depuis la console Keycloak |
| Fichier `staging.env` | `SHELL_API_INTERNAL_URL`, `CORE_DATA_INTERNAL_URL`, `CORE_DATA_LOG_LEVEL`, `WEB_UPSTREAM`, `API_UPSTREAM`, `CORE_DATA_UPSTREAM`, `KEYCLOAK_UPSTREAM` | adresses internes et journaux |
| Fichier `staging.env` | `SHELL_WEB_IMAGE`, `SHELL_API_IMAGE`, `CORE_DATA_API_IMAGE`, `STAGING_IMAGE_TAG` | références GHCR et tag ; le workflow les surcharge à chaque déploiement par le SHA du commit |

À prévoir côté DSI/VM :

- une VM avec Docker Engine et le plugin Docker Compose, joignable en SSH par une clé dédiée ;
- le DNS et les ports 80/443 ouverts vers Caddy (certificat automatique) ;
- un accès en lecture au registre GHCR (paquets publics ou `docker login ghcr.io` effectué sur la
  VM avec un jeton `read:packages`) ;
- un dossier de déploiement contenant `staging.env` et les copies du realm
  (`platform/identity/keycloak/import/`) et du thème (`platform/identity/keycloak/themes/estin/`)
  aux chemins indiqués par `KEYCLOAK_IMPORT_DIR` et `KEYCLOAK_THEME_DIR` ;
- côté P1 : le realm `estin` de staging doit accepter `${STAGING_PUBLIC_URL}` pour le client
  `estin-shell` (redirections OIDC, déconnexion, origines web), et son SMTP/`resetPasswordAllowed`
  doit être configuré dans la console (demandes dans
  [`docs/coordination/interfaces.md`](../../../docs/coordination/interfaces.md)).

### Déployer

Le workflow `.github/workflows/deploy-staging.yml` se déclenche sur `push` vers `main` et par
`workflow_dispatch` :

1. construire et pousser les images `ghcr.io/<owner>/estin-shell-web`, `estin-shell-api` et
   `estin-core-data-api`, **taguées par le SHA du commit** ;
2. si `vars.STAGING_ENABLED == 'true'` : copier `docker-compose.staging.yml` dans
   `STAGING_DEPLOY_DIR`, puis sur la VM exécuter `docker compose pull` et
   `docker compose up -d --remove-orphans` (les images et le tag sont passés par l'environnement) ;
3. vérifier les services et lancer le smoke test sur `STAGING_URL`.

Sans `STAGING_ENABLED=true`, les images sont publiées mais le déploiement est sauté avec un message
explicite. Déploiement manuel sur la VM (avec `staging.env` renseigné et `docker login ghcr.io` si
nécessaire) :

```bash
cd "$STAGING_DEPLOY_DIR"
STAGING_IMAGE_TAG=<sha-ou-tag> docker compose -p estin-staging --env-file staging.env \
  -f docker-compose.staging.yml up -d --remove-orphans
```

Les migrations sont appliquées automatiquement par les services one-shot `core-data-migrate`,
`pfe-migrate` et `pfe-stages-migrate` (`prisma migrate deploy`). **Le seed n'est jamais lancé par
défaut.**

Un nouveau module avec sa propre base ajoute au Compose : son service `<module>-migrate`, l'URL de
son schéma et, s'il garde des fichiers, son dossier `/data/<module>` (créé dans l'image `shell-api`)
et son volume.

### Retour arrière

Les images sont conservées dans GHCR par SHA. Pour revenir à une version précédente, relancer le
Compose sur la VM avec l'ancien tag (les références d'images restent celles de `staging.env`) :

```bash
cd "$STAGING_DEPLOY_DIR"
STAGING_IMAGE_TAG=<sha-précédent> docker compose -p estin-staging --env-file staging.env \
  -f docker-compose.staging.yml pull
STAGING_IMAGE_TAG=<sha-précédent> docker compose -p estin-staging --env-file staging.env \
  -f docker-compose.staging.yml up -d --remove-orphans
```

Un retour arrière d'image ne rejoue pas les migrations à l'envers : vérifier la compatibilité du
schéma ou restaurer une sauvegarde PostgreSQL si une migration a été cassante.

### Smoke test

Le workflow l'exécute après chaque déploiement ; en manuel, avec l'URL publique de staging :

```bash
base="${STAGING_URL%/}"
curl -fsS -o /dev/null -w '%{http_code}\n' "$base/"                                   # 200
curl -fsS "$base/auth/realms/${KEYCLOAK_REALM:-estin}/.well-known/openid-configuration" # issuer, endpoints OIDC
curl -fsS "$base/api/v1/core-data/health"                                              # {"status":"ok","version":"0.5.0"}
```

Le smoke test vérifie que `/` répond `200`, que la découverte OIDC contient `"issuer"` et que la
santé du référentiel répond `200` avec `"status":"ok"`.

### Seed optionnel (destructif)

Le profil `seed` est **désactivé par défaut**. Il exécute `scripts/seed.mjs` dans l'image
`core-data-api` : le script **vide (TRUNCATE) puis recharge** toutes les tables du référentiel avec
les données fictives de `platform/core-data/data/`. Ne l'utiliser que sur une base de recette que
l'on accepte de réinitialiser, jamais sur des données à conserver :

```bash
docker compose -p estin-staging --env-file staging.env \
  -f docker-compose.staging.yml --profile seed run --rm --no-deps core-data-seed
```

### Remarques

- Keycloak utilise sa base embarquée persistée dans le volume `keycloak-data` (suffisant pour la
  recette staging ; une base PostgreSQL dédiée serait à prévoir pour la production). Le realm n'est
  importé que s'il n'existe pas déjà : `--import-realm` ne met pas à jour un realm existant.
- Les données restent fictives (loi 18-07) et les secrets ne sont jamais commités : ils vivent dans
  les secrets GitHub Actions et dans `staging.env` sur la VM.
