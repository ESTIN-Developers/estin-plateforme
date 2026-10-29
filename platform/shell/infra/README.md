# Environnement de développement (Docker Compose)

- **Propriétaire** : P3 — Coque et DevOps
- **Fichiers** : [`docker-compose.yml`](docker-compose.yml), [`caddy/Caddyfile`](caddy/Caddyfile), [`.env.example`](.env.example)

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

## Staging (prévu)

Même fichier, avec en plus les images de la coque et de l'API, `KC_HOSTNAME` et
`KC_HTTP_RELATIVE_PATH=/auth` sur l'adresse publique, HTTPS par Caddy. Livré au sprint suivant.
