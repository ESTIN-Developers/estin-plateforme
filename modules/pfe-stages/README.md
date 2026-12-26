# PFE et stages (module `pfe-stages`)

- **Équipe** : équipe 7 « THE H »
- **API** : `/api/v1/pfe-stages` ; **pages** : `/pfe-stages`
- **Schéma PostgreSQL** : `pfe_stages` (aucun autre schéma lu ni écrit)
- **Contrat** : [`contracts/openapi.yaml`](contracts/openapi.yaml)

Projets de fin d'études et stages, de la proposition des sujets à l'archivage du dossier.

## Fonctionnalités

- **Sujets** : brouillon, soumission (3 par enseignant et par an), décision de la scolarité, historique,
  réutilisation d'une année à l'autre, ouverture par spécialité.
- **Candidatures et affectations** : une affectation par étudiant, capacité du sujet respectée,
  annulation ou changement motivé par la scolarité.
- **Stage** : déclaration de l'organisme d'accueil, décision, convention de stage à imprimer.
- **Dossier** : autorisation de soutenance, mémoire et rapport de plagiat, en PDF, versions conservées.
- **Soutenances** : plages, jury de trois membres, conflits bloqués et nommés, proposition de planning,
  rapport du président.
- **Scolarité** : indicateurs, sujets à surveiller, export CSV des affectations, relances, journal
  d'audit, archives (dossier complet en ZIP).
- **Avis** dans l'application à chaque étape.

Le module réécrit dans la stack de la plateforme (ADR-0002) une application de l'équipe.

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
| `PFE_STAGES_STORAGE_DIR` | Dossier des PDF déposés, à sauvegarder avec la base | `modules/pfe-stages/backend/storage` |

Pour remplir une base vide d'un dossier à chaque étape, la maquette du référentiel étant lancée :

```bash
pnpm nx build @estin/pfe-stages-backend
CORE_DATA_URL=http://localhost:4011 pnpm --filter @estin/pfe-stages-backend demo
```

`etu-0083` a des candidatures en attente, `ens-0010` un rapport de soutenance à déposer, `adm-0001`
des sujets et un stage à examiner.

## Tests

```bash
pnpm nx run-many -t lint test build -p @estin/pfe-stages-backend @estin/pfe-stages-frontend
pnpm --filter @estin/pfe-stages-backend test:db   # PostgreSQL requis (droit CREATEDB)
```

`test` vérifie les règles, l'accès de chaque route par rôle et la conformité du code au contrat.
`test:db` joue les parcours sur une base jetable, créée puis supprimée ; la CI ne la lance pas encore.

## Routes et rôles

Une ressource qu'une personne n'a pas à voir répond 404, une action que son rôle interdit 403.

| Route | `student` | `teacher`, `department-head` | `administration` |
|---|---|---|---|
| `GET /health` | public | public | public |
| `GET /subjects`, `GET /subjects/{id}` | validés, ouverts à sa spécialité | les siens ; lecture des validés | tous |
| `POST /subjects`, `GET /subjects/quota` | — | oui | — |
| `PUT`, `DELETE /subjects/{id}`, `POST …/submission`, `…/reuse` | — | les siens | — |
| `GET /subjects/{id}/events` | — | les siens | tous |
| `POST /subjects/{id}/review`, `…/decision` | — | — | oui |
| `GET /applications`, `GET /applications/{id}` | les siennes | celles de ses sujets | toutes |
| `POST /applications`, `POST …/{id}/withdrawal` | les siennes | — | — |
| `POST /applications/{id}/rejection` | — | celles de ses sujets | — |
| `GET`, `PUT /applications/settings` | lecture | lecture | oui |
| `GET /assignments` | la sienne | celles de ses sujets | toutes |
| `POST /assignments` | — | sur ses sujets | — |
| `POST /assignments/{id}/cancellation`, `…/change` | — | — | oui |
| `GET /files` | le sien | ceux de ses étudiants | tous |
| `GET /files/{id}`, versions et contenu | le sien | encadrés ou jury | tous |
| `POST /files/{id}/documents/{type}` | mémoire, plagiat | autorisation | — |
| `GET`, `POST`, `DELETE /defense-slots` | — | — | oui |
| `GET /defenses`, `GET /defenses/{id}`, rapports | la sienne | encadrées ou jury | toutes |
| `POST`, `PUT`, `DELETE /defenses…`, `POST /defenses/proposal`, `…/archiving` | — | — | oui |
| `POST /defenses/{id}/holding` | — | président du jury | oui |
| `POST /defenses/{id}/reports` | — | président du jury | — |
| `GET /internships`, `GET /internships/{id}` | les siens | ceux de ses étudiants | tous |
| `POST`, `PUT /internships…`, `POST …/withdrawal` | les siens | — | — |
| `POST /internships/{id}/decision` | — | — | oui |
| `GET /indicators`, `/subject-watch`, `/assignment-summary`, `/audit-events`, `/archives…` | — | — | oui |
| `POST /reminders` | — | — | oui |
| `GET /notifications`, `POST /notifications/read`, `…/{id}/read` | les siens | les siens | les siens |

## Besoins envers le socle

| Besoin | Équipe | Contournement en attendant |
|---|---|---|
| Spécialité de l'étudiant (dont « systèmes intelligents et connectés », sans département) | P2 | Déduite du département ; un étudiant sans correspondance n'est pas restreint |
| Lancer la cible `test:db` en CI | P3 | Lancée en local |
| Envoi de fichiers par `apiSend` (il impose le type JSON) | P3 | `fetch` direct vers la même route, erreurs au même format |
| Stockage de fichiers partagé et sauvegardé | P3 | Dossier local, derrière `DocumentStorage` |
