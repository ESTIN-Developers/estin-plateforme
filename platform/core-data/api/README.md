# `@estin/core-data-api` — service du référentiel (P2)

Service NestJS qui remplace la maquette `4011` par une API adossée à PostgreSQL, en **lecture et
écriture** pour les étudiants, les enseignants et les salles, avec **import CSV des étudiants**, des
**notifications in-app** et un **dépôt de fichiers**. Il implémente le contrat
`platform/core-data/contracts/referentiel.openapi.yaml` (**v1.0.0**, additif par rapport à la
v0.2.0 : les 12 opérations de lecture sont inchangées). Le service écoute sur le port **3333**,
sous `/api/v1/core-data`.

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
| `CORE_DATA_FILES_DIR` | non | dossier temporaire système (`estin-core-data-files`) | Dossier de stockage des contenus de fichiers, hors dépôt (volume dédié en dev/staging) |

## Démarrage

```powershell
pnpm install
pnpm --filter @estin/core-data-api db:generate   # client Prisma → src/generated/prisma/
Copy-Item platform/core-data/api/.env.example platform/core-data/api/.env
pnpm --filter @estin/core-data-api db:setup      # migrations + jeu de données fictif
pnpm --filter @estin/core-data-api build
pnpm --filter @estin/core-data-api start         # http://localhost:3333/api/v1/core-data
```

`GET /api/v1/core-data/health` répond `{ "status": "ok", "version": "0.6.0" }` sans jeton.
Une route inconnue répond `{ "code": "ROUTE_NOT_FOUND", … }` (format commun de la coque).

### Base locale sans Docker

```powershell
pnpm exec prisma dev start estin   # depuis platform/core-data/
# La commande affiche l'URL PostgreSQL à mettre dans DATABASE_URL (port variable).
pnpm --filter @estin/core-data-api db:setup
```

`db:setup` applique `prisma migrate deploy` (migration initiale + séquences d'identifiants +
`import_jobs` + index de performance) puis recharge le jeu de données de façon déterministe
(`TRUNCATE` contrôlé + `platform/core-data/data/*.json`). Comptes attendus : 3 départements,
2 années universitaires, 4 semestres, 10 promotions, 12 groupes, 24 enseignants, 106 étudiants,
106 inscriptions, 21 salles, 0 import et 0 fichier. Le *seed* replace aussi les séquences : la
première création par l'API donne `etu-0107`, `ens-0025`, le premier import `imp-0001` et le
premier fichier `fil-0001`.

## Routes

| Ressource | Liste | Fiche | Création (`administration`) | Modification (`administration`) |
|---|---|---|---|---|
| Départements | `GET /departments` | `GET /departments/{id}` | — | — |
| Années universitaires | `GET /academic-years` | `GET /academic-years/{id}` | — | — |
| Promotions | `GET /cohorts` | `GET /cohorts/{id}` | — | — |
| Salles | `GET /rooms` | `GET /rooms/{id}` | `POST /rooms` → `201` + `Location` | `PATCH /rooms/{roomId}` → `200` |
| Enseignants | `GET /teachers` | `GET /teachers/{teacherId}` | `POST /teachers` → `201` + `Location` | `PATCH /teachers/{teacherId}` → `200` |
| Étudiants | `GET /students` | `GET /students/{studentId}` | `POST /students` → `201` + `Location` | `PATCH /students/{studentId}` → `200` |
| Imports étudiants (CSV) | — | `GET /imports/{importId}` | `POST /imports/students` (CSV) → `200` rapport | — |
| Notifications | `GET /notifications` (les siennes) | `PATCH /notifications/{id}/read` | `POST /notifications` → `201` | — |
| Fichiers | — | `GET /files/{id}` + `GET /files/{id}/content` | `POST /files` → `201` + `Location` | `DELETE /files/{id}` → `204` |

Les listes paginées renvoient `{ data: [...], pagination: {...} }`. Filtres et tris sont ceux du
contrat : `page`, `pageSize` (100 au plus), `q`, `ids` (100 au plus), `sort`, puis les filtres
propres à chaque ressource. `?capacity=` est accepté comme alias de `?minCapacity=` pour les
salles. Tout paramètre de liste inconnu est refusé en `422 VALIDATION_FAILED`.

### Import CSV étudiants (Lot 2)

- `POST /imports/students?dryRun=<bool>&mode=<partial|atomic>&fileName=<nom>` : corps `text/csv` (UTF-8, `;` ou `,`, BOM toléré, 5 Mo / 5000 lignes max). Retourne un rapport `ImportReport`.
- `GET /imports/{importId}` : relit le rapport (`imp-NNNN`).
- Accès : rôle `administration` uniquement.
- `dryRun=true` : validation + compteurs, aucune écriture métier.
- `mode=partial` : applique les lignes valides, rapporte les erreurs.
- `mode=atomic` : tout ou rien (rollback complet à la première erreur).
- Upsert par `registrationNumber` (idempotent) ; identifiant interne `etu-NNNN` jamais réattribué.
- Rapport ligne par ligne : `line`, `column`, `code` (`REQUIRED|TYPE|FORMAT|MIN_LENGTH|MAX_LENGTH|MINIMUM|MAXIMUM|NOT_ALLOWED`), `message`.
- Documentation : `platform/core-data/docs/import-etudiants.md`. Fragment OpenAPI pour Lot 1 : `platform/core-data/docs/import-openapi-fragment.yaml`. Snippet démo : `platform/core-data/docs/import-demo-snippet.md`.

### Fichiers (lot 3 et Sprint 3)

- `POST /files` : corps JSON `{ fileName, mimeType, contentBase64 }`, 5 Mo au plus une fois
  décodé, types `pdf`, `png`, `jpeg`, `docx` ou `txt` ; retourne `201` + `Location` +
  `FileObject` (`fil-NNNN`).
- `GET /files/{fileId}` : métadonnées ; `GET /files/{fileId}/content` : contenu binaire
  (`application/octet-stream`).
- `DELETE /files/{fileId}` : suppression logique (`204`), le fichier devient illisible (`404`).
- Tous les rôles authentifiés peuvent déposer ; seul le propriétaire ou `administration` peut
  lire ou supprimer.
- Le contenu est stocké hors dépôt dans `CORE_DATA_FILES_DIR` (écriture atomique, clé
  `fil-NNNN`) ; aucun nom fourni par l'utilisateur n'est utilisé comme chemin.
- Documentation complète : `platform/core-data/docs/fichiers.md`.

### Écriture : payloads et règles

Les schémas complets sont dans le contrat (`StudentCreate`, `StudentUpdate`, `EnrollmentInput`,
`TeacherCreate`, `TeacherUpdate`, `RoomCreate`, `RoomUpdate`). En résumé :

- **Étudiant (`POST /students`)** : `registrationNumber` (`AAAA-NNNN`, cohérent avec `entryYear`),
  `lastName`, `firstName`, `sex`, `birthDate` (`AAAA-MM-JJ`, entre 1900 et aujourd'hui),
  `birthPlace`, `institutionalEmail`, `entryYear`, noms arabes optionnels, et `enrollment`
  (`academicYearId`, `cohortId`, `groupId`, `status`). L'étudiant et son inscription sont créés
  **dans une seule transaction** : si l'inscription échoue, rien n'est créé. L'identifiant
  `etu-NNNN` est attribué par une séquence PostgreSQL.
- **Modification d'un étudiant (`PATCH /students/{studentId}`)** : seuls les champs fournis sont
  modifiés. Fournir `enrollment` met à jour l'inscription de l'année indiquée ou la crée si elle
  n'existe pas encore.
- **Enseignant (`POST /teachers`)** : `staffNumber` (`ENS-NNNN`), `title` (`Pr`, `Dr`, `M.`,
  `Mme`), `lastName`, `firstName`, `sex`, `institutionalEmail`, `departmentId`, `grade`,
  `employmentStatus`, `domains`, `active` (`true` par défaut). Le département doit exister.
- **Salle (`POST /rooms`)** : `code` unique (majuscules, chiffres, tirets), `label`, `building`,
  `floor`, `type`, `capacity` (≥ 1), `examCapacity` (`0 ≤ examCapacity ≤ capacity`), `equipment`,
  `accessible`, `active` (`true` par défaut). L'identifiant `sal-…` est dérivé du code à la
  création (`ZZ-101` → `sal-zz-101`) et reste stable si le code change ensuite.
- **Cohérence de l'inscription** : année, promotion et groupe doivent exister ; le groupe doit
  appartenir à la promotion, et la promotion à l'année.
- **Doublons** : `registrationNumber` et `institutionalEmail` (étudiants), `staffNumber` et
  `institutionalEmail` (enseignants), `code` (salles) renvoient `409 RESOURCE_CONFLICT` avec
  `detail: { resource, field, value }`. La contrainte unique PostgreSQL tranche en cas de course
  entre deux requêtes.
- **Pas de suppression physique** : désactivation par `active: false` (enseignant, salle) ou par
  le statut d'inscription (`suspended`, `withdrawn`, `graduated`).
- **Validation** : `422 VALIDATION_FAILED` avec `detail.fields[]` (`{ path, rule, message }`),
  toutes les erreurs accumulées ; champ inconnu refusé (`NOT_ALLOWED`) ; corps `PATCH` vide refusé
  (`path: "body"`, `REQUIRED`).

Exemple (jeton `administration` requis) :

```powershell
$base = 'http://localhost:3333/api/v1/core-data'
$headers = @{ Authorization = "Bearer $env:TOKEN" }

$etudiant = @{
  registrationNumber = '2026-9101'
  lastName = 'Testeur'; firstName = 'Amina'; sex = 'F'
  birthDate = '2005-03-15'; birthPlace = 'Alger'
  institutionalEmail = 'amina.testeur@etu.estin.test'
  entryYear = 2026
  enrollment = @{
    academicYearId = 'au-2026-2027'
    cohortId = 'pro-2026-1cs-ia'
    groupId = 'grp-2026-1cs-ia-g1'
    status = 'enrolled'
  }
} | ConvertTo-Json -Depth 4

$response = Invoke-WebRequest -Method Post -Uri "$base/students" -Headers $headers `
  -ContentType 'application/json' -Body $etudiant
$response.StatusCode                 # 201
$response.Headers.Location           # /api/v1/core-data/students/etu-0107
($response.Content | ConvertFrom-Json).id

Invoke-RestMethod -Method Patch -Uri "$base/students/etu-0107" -Headers $headers `
  -ContentType 'application/json' -Body (@{ lastName = 'Modifié' } | ConvertTo-Json)
```

La réponse d'écriture suit la projection de lecture : `birthDate` et `birthPlace` ne sont présents
que pour `administration` (ou l'étudiant lui-même en lecture).

### Import CSV des étudiants (lot 2)

`POST /imports/students` reçoit un corps `text/csv` (5 000 lignes / 5 Mo au plus), réservé à
`administration`. `dryRun=false` (d?faut) applique les lignes valides (`mode=partial`, d?faut) ou tout ou rien
(`mode=atomic`) ; `dryRun=true` valide et compte sans ?crire dans `students` ni `enrollments`. Le matricule sert de clé d'idempotence. Le rapport d'erreurs ligne par ligne est
relisible via `GET /imports/{importId}`. Documentation complète, colonnes, codes d'erreur et
exemples : `platform/core-data/docs/import-etudiants.md`.

```powershell
$base = 'http://localhost:3333/api/v1/core-data'
$headers = @{ Authorization = "Bearer $env:TOKEN" }

# Dry-run : aucun écrit métier
Invoke-RestMethod -Method Post -Uri "$base/imports/students?fileName=rentree-2026.csv" `
  -Headers $headers -ContentType 'text/csv; charset=utf-8' `
  -InFile 'students.csv'

# Application partielle, puis relecture du rapport
$rapport = Invoke-RestMethod -Method Post `
  -Uri "$base/imports/students?dryRun=false&mode=partial" `
  -Headers $headers -ContentType 'text/csv; charset=utf-8' -InFile 'students.csv'
Invoke-RestMethod -Uri "$base/imports/$($rapport.data.id)" -Headers $headers
```

## Authentification

Toutes les routes exigent un jeton `Authorization: Bearer …` émis par le realm Keycloak `estin`
de P1, sauf `/health`. La vérification est faite par `@estin/identity-auth` (guard global, fermé
par défaut). Les rôles sont `student`, `teacher`, `administration`, `department-head` :

- listes et fiches : tout compte authentifié ;
- liste des étudiants : personnel uniquement (un étudiant reçoit `403 AUTH_FORBIDDEN`) ;
- fiche étudiant : le personnel, ou l'étudiant lui-même ;
- **écriture** (`POST`/`PATCH` étudiants, enseignants, salles, `POST` import) : `administration`
  uniquement ; `student`, `teacher` et `department-head` reçoivent `403 AUTH_FORBIDDEN` ;
- **notifications** : chaque compte lit les siennes ; l'envoi est réservé à `teacher`,
  `department-head` et `administration` (`teacher`/`department-head` limités à leur département) ;
- **fichiers** : chaque compte dépose et lit les siens ; `administration` lit tout ;
- `birthDate` / `birthPlace` : `administration` et l'étudiant lui-même ; les clés sont **absentes**
  de la réponse pour les autres rôles (loi 18-07).

## Migrations

- D?ploiement ou base vide : `pnpm --filter @estin/core-data-api db:setup` (applique les migrations versionn?es, puis le seed).
- Application seule (CI, staging) : `pnpm --filter @estin/core-data-api db:deploy`.
- Nouvelle migration en d?veloppement : `pnpm --filter @estin/core-data-api db:migrate`.
- Ne jamais modifier une migration d?j? appliqu?e ; en ajouter une nouvelle.
- Migrations actuelles : `20261130230558_init`, `20261214090000_id_sequences`, `20261219090000_import_students`, `20261222120000_notifications_files`.

## Tests

```powershell
pnpm --filter @estin/core-data-api lint
pnpm --filter @estin/core-data-api test
```

La suite couvre les tests existants, le lot 3 (notifications et conformité AJV) et les fichiers (7 tests d'intégration dédiés au dépôt, aux métadonnées, au contenu, aux accès, à la suppression logique, à la traversée de chemin et à la validation) : unitaires (configuration, requêtes, parseur CSV) et intégration.
Les tests d'intégration **ouvrent PostgreSQL** et supposent la base peuplée par `db:setup` (ils
vérifient les 106 étudiants et 106 inscriptions au démarrage). Ils couvrent l'authentification,
les rôles, les filtres, la pagination, les champs sensibles, les erreurs, la non-régression face à
la maquette (13 réponses de référence figées dans `api/test/golden/` et comparées au service),
les opérations d'écriture et l'import CSV : dry-run sans écriture, application partielle, atomicité,
idempotence, rapport relisible, erreurs de fichier, rôles, conformité AJV du rapport et import
chronométré de 1 000 lignes. Les tests d'écriture et d'import suppriment leurs propres données
après chaque test.

## Démonstration du Sprint 2

```powershell
# Base peuplée (DATABASE_URL dans l'environnement ou base du Compose de P3 par défaut)
pnpm --filter @estin/core-data-api build
.\platform\core-data\scripts\demo-sprint2.ps1
# ou avec une base explicite :
.\platform\core-data\scripts\demo-sprint2.ps1 -DatabaseUrl 'postgresql://postgres:postgres@localhost:51218/template1?sslmode=disable&schema=core_data'
```

Le script démarre le service en mémoire avec un émetteur de jetons de test local (aucun Keycloak
nécessaire), déroule création → lecture → erreurs `401`/`403`/`409`/`422` sur des données fictives
préfixées `demo`, puis nettoie ce qu'il a créé. Il peut être rejoué sans intervention manuelle.
L'import CSV (lot 2) est documenté ci-dessus et dans `docs/import-etudiants.md` ; son scénario de
démonstration sera branché dans le script par le lot 1. Les notifications et fichiers sont
documentés ci-dessus.

## Comportements utiles

- `?ids=` conserve l'ordre demandé, sauf si `sort` est fourni explicitement (le tri explicite gagne).
- La recherche `q` ignore casse et accents. Elle est normalisée en mémoire après **une** requête
  par liste : suffisant pour le volume du référentiel. `unaccent` est disponible dans PostgreSQL
  mais non installé sur la base de développement ; le passage en SQL est documenté comme évolution
  ultérieure.
- La fiche étudiant projette l'inscription la plus récente ; sans inscription, la fiche répond
  `404 RESOURCE_NOT_FOUND`.
- Les séquences `student_id_seq` / `teacher_id_seq` ne réattribuent jamais un numéro : un échec de
  transaction peut laisser un trou dans la numérotation (`etu-0107`, puis `etu-0109`), c'est admis.
- Une salle garde son identifiant `sal-…` même après changement de code.

## Liens

- Contrat : `platform/core-data/contracts/referentiel.openapi.yaml`
- Contrat : `platform/core-data/contracts/source/referentiel.openapi.yaml` (fragment d'import intégré)
- Modèle et conventions : `platform/core-data/docs/`
- Import CSV : `platform/core-data/docs/import-etudiants.md`
- Fichiers : `platform/core-data/docs/fichiers.md`
- Nouveautés et exemples : `platform/core-data/NOTES-DE-VERSION.md` (§ 0.6.0)
- Décisions d'architecture : `docs/adr/0007-service-referentiel.md`,
  `docs/adr/0008-api-ecriture-referentiel.md`, `docs/adr/0009-import-csv-etudiants.md`,
  `docs/adr/0011-notifications-fichiers.md`
- Conformité : `platform/core-data/docs/rapport-conformite-lot3.md`
