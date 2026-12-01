# `@estin/core-data-api` — service du référentiel (P2)

Service NestJS en lecture seule qui remplace la maquette `4011` par une API adossée à PostgreSQL.
**Le contrat ne change pas** : `platform/core-data/contracts/referentiel.openapi.yaml` (v0.2.0).
Le service écoute sur le port **3333**, sous `/api/v1/core-data`.

## Prérequis

- Node 24.15 et pnpm 12 (espace de travail fourni par P3) ;
- PostgreSQL 18 : Docker Compose de P3 (`platform/shell/infra/`) ou base locale
  `prisma dev` pour un poste sans Docker.

## Configuration

Copier `platform/core-data/api/.env.example` en `.env`, puis adapter :

| Variable | Obligatoire | Défaut | Rôle |
|---|---|---|---|
| `DATABASE_URL` | oui | — | PostgreSQL, schéma `core_data` (`?schema=core_data`) |
| `PORT` | non | `3333` | Port HTTP du service |
| `IDENTITY_ISSUER_URL` | non | `http://localhost:8080/realms/estin` | Émetteur Keycloak de P1 (`iss` des jetons) |
| `LOG_LEVEL` | non | `info` | `debug`, `info`, `warn`, `error` |

## Démarrage

```powershell
pnpm install
pnpm --filter @estin/core-data-api db:generate   # client Prisma → src/generated/prisma/
Copy-Item platform/core-data/api/.env.example platform/core-data/api/.env
pnpm --filter @estin/core-data-api db:setup      # migrations + jeu de données fictif
pnpm --filter @estin/core-data-api build
pnpm --filter @estin/core-data-api start         # http://localhost:3333/api/v1/core-data
```

`GET /api/v1/core-data/health` répond `{ "status": "ok", "version": "0.3.0" }` sans jeton.
Une route inconnue répond `{ "code": "ROUTE_NOT_FOUND", … }` (format commun de la coque).

### Base locale sans Docker

```powershell
pnpm exec prisma dev start estin   # depuis platform/core-data/
# La commande affiche l'URL PostgreSQL à mettre dans DATABASE_URL (port variable).
pnpm --filter @estin/core-data-api db:setup
```

`db:setup` applique `prisma migrate deploy` puis recharge le jeu de données de façon déterministe
(`TRUNCATE` contrôlé + `platform/core-data/data/*.json`). Comptes attendus : 3 départements,
2 années universitaires, 4 semestres, 10 promotions, 12 groupes, 24 enseignants, 106 étudiants,
106 inscriptions, 21 salles.

## Routes

| Ressource | Liste | Fiche | Réponse de liste |
|---|---|---|---|
| Départements | `GET /departments` | `GET /departments/{id}` | `{ data: Department[] }` |
| Années universitaires | `GET /academic-years` | `GET /academic-years/{id}` | `{ data: AcademicYear[] }` |
| Promotions | `GET /cohorts` | `GET /cohorts/{id}` | `CohortPage` (paginée) |
| Salles | `GET /rooms` | `GET /rooms/{id}` | `RoomPage` (paginée) |
| Enseignants | `GET /teachers` | `GET /teachers/{id}` | `TeacherPage` (paginée) |
| Étudiants | `GET /students` | `GET /students/{id}` | `StudentPage` (paginée) |

Filtres et tris sont ceux du contrat : `page`, `pageSize` (100 au plus), `q`, `ids` (100 au plus),
`sort`, puis les filtres propres à chaque ressource. `?capacity=` est accepté comme alias de
`?minCapacity=` pour les salles. Tout paramètre de liste inconnu est refusé en
`422 VALIDATION_FAILED`.

## Authentification

Toutes les routes exigent un jeton `Authorization: Bearer …` émis par le realm Keycloak `estin`
de P1, sauf `/health`. La vérification est faite par `@estin/identity-auth` (guard global, fermé
par défaut). Les rôles sont `student`, `teacher`, `administration`, `department-head` :

- listes et fiches : tout compte authentifié ;
- liste des étudiants : personnel uniquement (un étudiant reçoit `403 AUTH_FORBIDDEN`) ;
- fiche étudiant : le personnel, ou l'étudiant lui-même ;
- `birthDate` / `birthPlace` : `administration` et l'étudiant lui-même ; les clés sont **absentes**
  de la réponse pour les autres rôles (loi 18-07).

## Tests

```powershell
pnpm --filter @estin/core-data-api lint
pnpm --filter @estin/core-data-api test
```

La suite compte 70 tests : unitaires (configuration, requêtes) et intégration. Les tests
d'intégration **ouvrent PostgreSQL** et supposent la base peuplée par `db:setup` (ils vérifient
les 106 étudiants et 106 inscriptions au démarrage). Ils couvrent l'authentification, les rôles,
les filtres, la pagination, les champs sensibles, les erreurs et la non-régression face à la
maquette : 13 réponses de référence sont figées dans `api/test/golden/` et comparées au service.

## Comportements utiles

- `?ids=` conserve l'ordre demandé, sauf si `sort` est fourni explicitement (le tri explicite gagne).
- La recherche `q` ignore casse et accents. Elle est normalisée en mémoire après **une** requête
  par liste : suffisant pour le volume du référentiel, à porter en SQL (`unaccent`) au Sprint 3.
- La fiche étudiant projette l'inscription la plus récente ; sans inscription, la fiche répond
  `404 RESOURCE_NOT_FOUND`.
- Le service est en lecture seule : aucune route d'écriture au Sprint 1.

## Liens

- Contrat : `platform/core-data/contracts/referentiel.openapi.yaml`
- Modèle et conventions : `platform/core-data/docs/`
- Nouveautés et exemples : `platform/core-data/NOTES-DE-VERSION.md` (§ 0.3.0)
- Décision d'architecture : `docs/adr/0007-service-referentiel.md`
