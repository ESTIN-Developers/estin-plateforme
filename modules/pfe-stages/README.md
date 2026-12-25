# PFE et stages (module `pfe-stages`)

- **Équipe** : équipe 7 « THE H »
- **API** : `/api/v1/pfe-stages` ; **pages** : `/pfe-stages`
- **Schéma PostgreSQL** : `pfe_stages` (aucun autre schéma lu ni écrit)
- **Contrat** : [`contracts/openapi.yaml`](contracts/openapi.yaml)

Projets de fin d'études et stages, de la proposition des sujets à l'archivage du dossier.

## État du portage

Le module reprend une application existante de l'équipe (API en Go), réécrite dans la stack de la
plateforme (ADR-0002), fonctionnalité par fonctionnalité.

| Fonctionnalité | API | Pages |
|---|---|---|
| Sujets, historique, réutilisation, spécialités | Fait | À faire |
| Avis dans l'application, journal d'audit | Fait (écriture du journal) | À faire |
| Candidatures et affectations | À faire | À faire |
| Dossier : autorisation, mémoire, rapport de plagiat | À faire | À faire |
| Soutenances, jurys, proposition de planning, rapports | À faire | À faire |
| Stages et conventions | À faire | À faire |
| Tableau de bord, exports, relances, archives | À faire | À faire |

## Démarrer en local

```bash
docker compose -f platform/shell/infra/docker-compose.yml up -d postgres keycloak
node platform/core-data/mock/server.mjs                   # référentiel, port 4011
pnpm --filter @estin/pfe-stages-backend db:migrate
CORE_DATA_URL=http://localhost:4011 IDENTITY_SESSION_SECRET="$(openssl rand -base64 32)" pnpm dev
```

| Variable | Rôle | Par défaut |
|---|---|---|
| `PFE_STAGES_DATABASE_URL` | Base PostgreSQL du module | `postgresql://estin:estin-dev@localhost:5432/estin?schema=pfe_stages` |
| `CORE_DATA_URL` | API du référentiel (P2) | `http://localhost:4010` |

## Tests

```bash
pnpm nx run-many -t lint test build -p @estin/pfe-stages-backend @estin/pfe-stages-frontend
pnpm --filter @estin/pfe-stages-backend test:db   # PostgreSQL requis (droit CREATEDB)
```

`test` vérifie les règles, l'accès de chaque route par rôle et la conformité du code au contrat.
`test:db` joue les parcours sur une base jetable, créée puis supprimée ; la CI ne la lance pas encore.

## Routes et rôles

| Route | `student` | `teacher`, `department-head` | `administration` |
|---|---|---|---|
| `GET /health` | public | public | public |
| `GET /subjects`, `GET /subjects/{id}` | validés, ouverts à sa spécialité | les siens ; lecture des validés | tous |
| `POST /subjects`, `GET /subjects/quota` | — | oui | — |
| `PUT`, `DELETE /subjects/{id}` | — | les siens | — |
| `GET /subjects/{id}/events` | — | les siens | tous |
| `POST /subjects/{id}/submission`, `/reuse` | — | les siens | — |
| `POST /subjects/{id}/review`, `/decision` | — | — | oui |
| `GET /notifications`, `POST /notifications/read`, `/notifications/{id}/read` | les siens | les siens | les siens |

## Besoins envers le socle

| Besoin | Équipe | Contournement en attendant |
|---|---|---|
| Spécialité de l'étudiant (dont « systèmes intelligents et connectés », sans département) | P2 | Déduite du département ; un étudiant sans correspondance n'est pas restreint |
| Lancer la cible `test:db` en CI | P3 | Lancée en local |
