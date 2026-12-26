# Notes de version — Noyau de données (P2)

## 0.6.0 — Sprint 2, lot 3 et Sprint 3, lot 1 (2026-12-23) — notifications in-app, fichiers et conformité

Le noyau gagne deux services transverses : les **notifications in-app** (rappel, décision, résultat)
et le **dépôt de fichiers** (justificatifs, rapports). Le contrat reste **v1.0.0** : les schémas et
opérations notifications et fichiers, retirés au lot 1 faute d'implémentation, sont réintégrés au
contrat ; le lot 3 en livre l'implémentation, les tests de conformité AJV et de rôle, et le rapport
de conformité. Décision : `docs/adr/0011-notifications-fichiers.md` (`Proposé`).

### Nouveautés

- `GET /notifications` (`200`) : notifications de l'appelant uniquement, pagination
  `{ data, pagination }`, de la plus récente à la plus ancienne.
- `PATCH /notifications/{notificationId}/read` (`200`) : marque comme lue, **idempotent** ; `404`
  si la notification est inconnue ou destinée à un autre compte.
- `POST /notifications` (`201`) : `administration` notifie tout destinataire ; `teacher` et
  `department-head` ne notifient que les destinataires de leur département (`403` sinon).
  L'expéditeur est déduit du jeton. Destinataire inconnu : `422`.
- E-mail différé : table `email_outbox` + interface `EmailTransport` avec implémentation **console**
  (aucune dépendance, SMTP réel hors périmètre).
- `POST /files` (`201` + en-tête `Location`) : corps JSON `{ fileName, mimeType, contentBase64 }`,
  **5 Mo** décodés au plus, types `pdf`/`png`/`jpeg`/`docx`/`txt`, nom nettoyé (pas de traversée).
- `GET /files/{fileId}` (`200`) : métadonnées ; `GET /files/{fileId}/content` (`200`) : contenu
  binaire ; `DELETE /files/{fileId}` (`204`) : suppression **logique** (`deletedAt`). Accès :
  propriétaire ou `administration`.
- Contenu stocké hors dépôt dans `CORE_DATA_FILES_DIR` (dossier temporaire système
  `estin-core-data-files` par défaut, volume dédié en dev/staging), avec écriture atomique et
  nettoyage si la création en base échoue ; métadonnées en base (`files`, clé `storageKey`) ;
  empreinte `sha256` calculée à la volée.
- Migration additive `20261222120000_notifications_files` (tables `notifications`, `files`
  avec `storage_key`, `email_outbox` ; séquences `not-NNNN`, `fil-NNNN`, `eml-NNNN`).
- Types exportés par `@estin/core-data-contracts` : `Notification`, `NotificationCreate`,
  `NotificationPage`, `FileObject`, `FileCreate`, `FileMimeType`.
- Service **0.6.0** : tests de conformité AJV et de rôle pour chaque opération, plus 7 tests
  d'intégration du service de fichiers (dépôt, métadonnées, contenu, accès, suppression logique,
  traversée de chemin, validation) ; les 143 tests existants et les 13 réponses golden restent
  verts. Documentation : `docs/fichiers.md`, rapport : `docs/rapport-conformite-lot3.md`.

### Compatibilité

Aucune opération existante ne change : les 12 lectures v0.2.0, les 6 écritures du lot 1 et l'import
du lot 2 sont inchangés. Les migrations sont additives. Le contrat publié reste v1.0.0.

### Exemples copiables

Prérequis : le service tourne sur `3333` et `TOKEN` est un jeton `administration` (compte de test
`adm-0001`).

```bash
export BASE=http://localhost:3333/api/v1/core-data
export TOKEN='…'

# Notifier un étudiant (administration)
curl -X POST "$BASE/notifications" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"recipientId":"etu-0083","type":"pfe","title":"Sujet validé","body":"Votre sujet est validé."}'

# L'étudiant relit ses notifications puis en marque une comme lue
curl -H "Authorization: Bearer $TOKEN_STUDENT" "$BASE/notifications"
curl -X PATCH -H "Authorization: Bearer $TOKEN_STUDENT" "$BASE/notifications/not-0001/read"

# Déposer un fichier (base64)
curl -X POST "$BASE/files" \
  -H "Authorization: Bearer $TOKEN_STUDENT" -H "Content-Type: application/json" \
  -d "{\"fileName\":\"rapport.txt\",\"mimeType\":\"text/plain\",\"contentBase64\":\"$(printf 'Hello' | base64)\"}"

# Relire les métadonnées, le contenu, puis supprimer
curl -H "Authorization: Bearer $TOKEN_STUDENT" "$BASE/files/fil-0001"
curl -H "Authorization: Bearer $TOKEN_STUDENT" "$BASE/files/fil-0001/content"
curl -X DELETE -H "Authorization: Bearer $TOKEN_STUDENT" "$BASE/files/fil-0001"
```

```ts
import type { NotificationPage, FileObject } from '@estin/core-data-contracts';

const notifs = await get<NotificationPage>('/notifications'); // get<T>() défini en 0.3.0
const file = await get<FileObject>('/files/fil-0001');
```

### Erreurs courantes

| Statut | Code | Cause |
|---|---|---|
| `401` | `AUTH_TOKEN_MISSING` | en-tête `Authorization` absent |
| `403` | `AUTH_FORBIDDEN` | rôle insuffisant (étudiant qui envoie), destinataire hors département, fichier d'un autre compte |
| `404` | `RESOURCE_NOT_FOUND` | notification/fichier inconnu, non destinataire, ou supprimé |
| `422` | `VALIDATION_FAILED` | corps invalide (`detail.fields[]`), destinataire inconnu, type MIME non autorisé, fichier > 5 Mo |

### Comportements et limites connues

- Le SMTP réel et le stockage objet (S3) sont hors périmètre du noyau (console et disque local).
- Le dossier `CORE_DATA_FILES_DIR` doit être monté sur un volume persistant en staging ; P3 porte
  le branchement Compose/volume.
- La suppression d'un fichier est logique : le contenu physique n'est pas effacé dans ce lot.
- `db:setup` recharge le référentiel et réinitialise les fichiers (`files: 0`, séquence `fil-`
  remise à 1), sans toucher aux notifications ni aux e-mails différés.
- Le rapport de conformité (`docs/rapport-conformite-lot3.md`) détaille la matrice endpoint × rôle.

## Exploitation — Sauvegardes PostgreSQL (A2-06, issue #13) (2026-12-22)

Sauvegardes automatiques et restaurations testées du référentiel (schéma `core_data`, extensible
aux futurs schémas modules) pour la reprise après incident. **Aucun changement de service ni de
contrat** : `@estin/core-data-api` reste en **0.4.0**, le contrat en **v1.0.0**, les **114 tests**
et les **13 réponses golden** restent verts. Décision : `docs/adr/0012-politique-sauvegarde-postgresql.md`
(`Proposé`).

### Nouveautés

- **ADR-0012 « Politique de sauvegarde PostgreSQL »** (`Proposé`) : outil `pg_dump` format custom,
  un dump par schéma avec liste configurable (`BACKUP_SCHEMAS`, défaut `core_data`), checksum
  SHA-256, chiffrement OpenSSL optionnel avec passphrase dans un fichier hors dépôt
  (`BACKUP_PASSPHRASE_FILE`), destination hors dépôt (`BACKUP_DIR`), alerte, limites. La
  fréquence (quotidienne + avant chaque migration), la rétention (7 quotidiennes + 4
  hebdomadaires), le chiffrement obligatoire, le RPO (24 h / 0 avant migration) et le RTO (1 h)
  sont des **propositions à valider par la DSI**.
- **Scripts** dans `platform/core-data/ops/backup/` :
  - `backup.sh` — `pg_dump -Fc -n <schéma>` par schéma, nom horodaté UTC, `.sha256`, chiffrement
    AES-256-CBC + PBKDF2 via OpenSSL (aucune passphrase affichée ni journalisée), rotation
    quotidienne/hebdomadaire (`weekly/`), journal, code de sortie non nul et alerte en cas
    d'échec ;
  - `restore.sh` — vérifie le checksum `.sha256`, déchiffre si nécessaire, `pg_restore` vers une
    base cible ; **refuse** une base cible non vide ou la base de développement
    `localhost:5432/estin` sans `--force` ;
  - `notify.sh` — message sur `stderr` + `alerts.log`, POST JSON vers `BACKUP_ALERT_WEBHOOK_URL`
    uniquement si la variable est définie (aucune URL réelle dans le dépôt) ;
  - `backup.ps1` — wrapper PowerShell pour Windows via un conteneur éphémère `postgres:18.6`,
    sans dépendance supplémentaire ;
  - `test-restore.sh` — test de bout en bout sur un conteneur jetable `estin-backup-test`
    (`postgres:18.6`, port libre) ;
  - `.env.example` (valeurs fictives), `.gitignore` local, `.gitattributes` (`*.sh text eol=lf`).
- **Test de restauration validé** (exécuté avec Docker) : migrations + *seed*, sauvegarde chiffrée,
  restauration dans une base vide, comptes identiques sur les **9 tables** (`academic_years` 2,
  `semesters` 4, `departments` 3, `cohorts` 10, `groups` 12, `students` 106, `enrollments` 106,
  `teachers` 24, `rooms` 21) et séquences alignées (`student_id_seq`, `teacher_id_seq`),
  démarrage de `@estin/core-data-api` sur la base restaurée avec
  `GET /api/v1/core-data/health` → `{"status":"ok","version":"0.4.0"}`, échec sur dump corrompu
  avec alerte `notify.sh` (journal + POST webhook), refus base non vide, refus base de dev,
  rotation de rétention (3/2) sans empreinte orpheline.
- **Documentation** : `platform/core-data/docs/sauvegardes.md` (politique, variables, exemples,
  restauration pas à pas pour la DSI, procédure de test, conduite à tenir en cas d'alerte) et
  `platform/core-data/docs/backup-cron-proposition.md` (exemple en texte pour P3 : cron et/ou
  workflow GitHub Actions + alerte).
- **Interface** : une ligne ajoutée dans `docs/coordination/interfaces.md` demandant à P3
  d'intégrer la planification et l'alerte sur staging.

### Exemple d'utilisation

```bash
# Sauvegarde chiffrée (configuration hors dépôt, voir .env.example)
export DATABASE_URL='postgresql://estin:estin-dev@localhost:5432/estin?schema=core_data'
export BACKUP_DIR='/var/backups/estin-exemple'
export BACKUP_PASSPHRASE_FILE='/run/secrets/estin_backup_passphrase_exemple'
bash platform/core-data/ops/backup/backup.sh

# Restauration dans une base vide (checksum vérifié, refus si base non vide)
bash platform/core-data/ops/backup/restore.sh \
  /var/backups/estin-exemple/core_data/core_data_20261222-020000.dump.enc \
  'postgresql://estin:<mot_de_passe_cible>@pg-reprise.exemple.invalid:5432/estin_reprise?schema=core_data'

# Test complet de restauration (conteneur jetable estin-backup-test uniquement)
bash platform/core-data/ops/backup/test-restore.sh
```

### Limites et suites

- Pas de PITR/WAL : le RPO dépend de la fréquence retenue ; le dump pré-migration couvre le RPO 0
  avant migration.
- La planification (cron ou workflow GitHub Actions) et l'alerte sur **staging** restent à la
  charge de **P3** (demande dans `docs/coordination/interfaces.md`, dépend de l'issue #27
  « déployé sur staging »).
- La politique (RPO, RTO, chiffrement obligatoire, rétention, emplacement hors site, canal
  d'alerte) reste à valider par la **DSI** (ADR-0012 `Proposé`).

## Sprint 3, lot 1 (2026-12-22) - contrat v1.0.0 final

- Contrat v1.0.0 : 12 lectures v0.2.0 inchangées, écritures du lot 1, import CSV (`POST /imports/students`, `GET /imports/{importId}`). Redocly 0 erreur, 0 avertissement ; 30 tests de contrat verts.
- Notifications et fichiers retirés du contrat : non implémentés, ne pas les exposer (réintégrés ensuite et implémentés par le lot 3 / PR #53 et le service de fichiers #31 / PR #54).
- Import : `dryRun=false` par défaut (application) ; `dryRun=true` simule sans écrire.
- Démonstration rejouée deux fois ; 146 tests API verts. Preuves : `docs/preuves-sprint3.md`.

```bash
# Simuler un import sans rien écrire
curl -X POST "$BASE/imports/students?dryRun=true&fileName=rentree-2026.csv" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: text/csv; charset=utf-8" --data-binary @students.csv
```

## 0.5.0 — Sprint 2, lot 2 (2026-12-15) — import CSV et performance

L'`administration` peut importer une liste d'étudiants en CSV : dry-run, application partielle ou
atomique, rapport d'erreurs ligne par ligne, idempotence et audit. Le contrat reste **v1.0.0** :
le fragment `docs/openapi-import.fragment.yaml` est transmis au lot 1, seul éditeur du contrat.
Décision : `docs/adr/0009-import-csv-etudiants.md` (`Proposé`).

### Nouveautés

- `POST /imports/students` (`200`) : corps `text/csv`, `dryRun=false` par d?faut (applique), `dryRun=true` pour simuler, `mode=partial`
  par défaut, `fileName` pour l'audit ; 5 000 lignes et 5 Mo au plus. Le job est toujours enregistré.
- `GET /imports/{importId}` (`200`) : relit le rapport d'un import passé.
- Parseur CSV sans dépendance : BOM UTF-8, séparateurs `;`/`,`, guillemets et `""`, retours
  `\r\n`/`\n`, accents, lignes vides finales, numéros de ligne.
- Validation par ligne : mêmes règles que `POST /students`, plus les contrôles de références
  (année, promotion, groupe) et de doublons dans le fichier ou en base. `EMAIL_CONFLICT` reste une
  erreur de ligne, jamais une réaffectation silencieuse.
- Idempotence par `registrationNumber` : création si absent, mise à jour de l'identité et upsert de
  l'inscription `(studentId, academicYearId)` si présent.
- `mode=atomic` : une transaction pour tout le fichier, rollback complet et statut `failed` ;
  `mode=partial` : lots de 100 lignes, fallback ligne par ligne en cas d'échec d'un lot.
- Migration additive `20261215090000_import_jobs` (table `import_jobs`, enums `partial`/`atomic`,
  `pending`/`completed`/`failed`, séquence `imp-NNNN`) ; *seed* remis à `import_jobs: 0`.
- Migration additive `20261215100000_perf_indexes` : `students(entry_year)`,
  `enrollments(academic_year_id, status)`, `teachers(active)`, `rooms(active)`.
- Service **0.5.0** : **143 tests** (13 tests unitaires du parseur, 12 tests d'intégration de
  l'import, 13 réponses golden inchangées). Import de 1 000 lignes mesuré à **6 039 ms**.
- Conformité AJV du rapport d'import vérifiée localement à partir du fragment, en attendant son
  intégration au contrat régénéré par le lot 1.

### Compatibilité

Aucune opération existante ne change : les 12 lectures v0.2.0 et les 6 écritures du lot 1 sont
inchangées. Les migrations sont additives. Le contrat publié reste v1.0.0 tant que le lot 1 n'a pas
intégré le fragment ; le service expose en avance les deux routes d'import.

### Exemples copiables

Prérequis : le service tourne sur `3333` et `TOKEN` est un jeton `administration`.

```bash
export BASE=http://localhost:3333/api/v1/core-data
export TOKEN='…'

# Simulation (dryRun=true) : compteurs et erreurs, aucune ?criture m?tier
curl -X POST "$BASE/imports/students?dryRun=true&fileName=rentree-2026.csv" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: text/csv; charset=utf-8" \
  --data-binary @students.csv

# Application partielle puis relecture du rapport
curl -X POST "$BASE/imports/students?dryRun=false&mode=partial" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: text/csv; charset=utf-8" \
  --data-binary @students.csv
curl -H "Authorization: Bearer $TOKEN" "$BASE/imports/imp-0001"
```

```ts
const response = await fetch(`${BASE}/imports/students?dryRun=false`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'text/csv; charset=utf-8' },
  body: csv,
});
if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
const { data: report } = await response.json();
// report.id, report.createdRows, report.updatedRows, report.errors[]
```

Format CSV, codes d'erreur, limites et preuves de performance :
`platform/core-data/docs/import-etudiants.md`.

### Erreurs courantes

Les erreurs de fichier restent au format commun (`422 VALIDATION_FAILED`, `detail.fields[]`) :
`FILE_EMPTY`, `FILE_TOO_LARGE`, `TOO_MANY_ROWS`, `HEADER_MISSING`, `HEADER_NOT_ALLOWED`,
`CONTENT_TYPE`, `CSV_INVALID`. Les erreurs de ligne sont dans le rapport `200` : `REQUIRED`,
`FORMAT`, `NOT_ALLOWED`, `INCOMPLETE_ROW`, `TOO_MANY_COLUMNS`, `REGISTRATION_YEAR_MISMATCH`,
`DUPLICATE_IN_FILE`, `ACADEMIC_YEAR_NOT_FOUND`, `COHORT_NOT_FOUND`, `COHORT_YEAR_MISMATCH`,
`GROUP_NOT_FOUND`, `GROUP_COHORT_MISMATCH`, `EMAIL_CONFLICT`, `UNEXPECTED`.

### Comportements et limites connues

- L'import ne supprime personne : une absence doit être explicite (`suspended`/`withdrawn`).
- Pas de fichier Excel natif ; la scolarité exporte en CSV UTF-8.
- `q` reste normalisé en mémoire : `unaccent` est disponible dans PostgreSQL mais non installé sur
  la base de développement ; le passage SQL est documenté comme évolution ultérieure.
- `db:setup` recharge le jeu de données et efface les imports de développement (`import_jobs: 0`).

## 0.4.0 — Sprint 2, lot 1 (2026-12-14) — API d'écriture et contrat v1.0.0

Le référentiel n'est plus en lecture seule : l'`administration` peut créer et modifier les
**étudiants** (avec leur inscription annuelle), les **enseignants** et les **salles**.
Le contrat passe en **v1.0.0**, évolution **additive** : les 12 opérations de lecture de la
v0.2.0 et leurs réponses sont inchangées ; six opérations `POST`/`PATCH` s'ajoutent.
Décision : `docs/adr/0008-api-ecriture-referentiel.md` (`Proposé`).

### Nouveautés

- `POST /students` (`201` + en-tête `Location`) : crée l'identité et l'inscription annuelle dans
  **une seule transaction** ; identifiant `etu-NNNN` attribué par une séquence PostgreSQL
  (`etu-0107` après un *seed* frais).
- `PATCH /students/{studentId}` (`200`) : modification partielle ; `enrollment` met à jour
  l'inscription de l'année ou la crée.
- `POST /teachers`, `PATCH /teachers/{teacherId}` : identifiant `ens-NNNN` par séquence
  (`ens-0025` après un *seed* frais), département existant obligatoire, `title` au format du
  contrat (`M.` stocké `M` en base).
- `POST /rooms`, `PATCH /rooms/{roomId}` : code unique, identifiant `sal-…` dérivé du code à la
  création (`ZZ-101` → `sal-zz-101`) puis stable même si le code change ; `0 ≤ examCapacity ≤
  capacity`.
- Validation accumulée : `422 VALIDATION_FAILED` avec `detail.fields[] = [{ path, rule, message }]`
  pour toutes les erreurs d'un corps (champs obligatoires, formats, bornes, énumérations, champ
  inconnu, corps vide, contrôles croisés). Doublons : `409 RESOURCE_CONFLICT` avec
  `detail: { resource, field, value }` ; identifiant inconnu : `404 RESOURCE_NOT_FOUND`.
- Écriture réservée à `administration` : `student`, `teacher` et `department-head` reçoivent
  `403 AUTH_FORBIDDEN` ; sans jeton, `401 AUTH_TOKEN_MISSING`.
- Nouveaux types exportés par `@estin/core-data-contracts` (paquet **1.0.0**) :
  `EnrollmentInput`, `StudentCreate`, `StudentUpdate`, `TeacherCreate`, `TeacherUpdate`,
  `RoomCreate`, `RoomUpdate`.
- Migration additive `20261214090000_id_sequences` (séquences `student_id_seq`,
  `teacher_id_seq`) ; le *seed* replace les séquences au-dessus du jeu de données.
- Service **0.4.0** : **114 tests** (70 existants + 44 nouveaux) dont les **13 réponses golden**
  inchangées ; démonstration rejouable : `platform/core-data/scripts/demo-sprint2.ps1`.

### Compatibilité

Les opérations de lecture v0.2.0 ne changent ni de chemin, ni de paramètres, ni de réponse : le
`git diff` de la source du contrat ne retire que des lignes de titre, de version et de
description. Aucune suppression physique n'est introduite : désactivation par `active: false`
(enseignant, salle) ou par le statut d'inscription (`suspended`, `withdrawn`, `graduated`).

### Exemples copiables

Prérequis (bash) : le service tourne sur `3333` et `TOKEN` est un jeton `administration` du realm
`estin` (compte de test `adm-0001`).

```bash
export BASE=http://localhost:3333/api/v1/core-data
export TOKEN='…'   # access_token Keycloak, rôle administration
```

#### Créer un étudiant et son inscription annuelle

```bash
curl -i -X POST "$BASE/students" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{
    "registrationNumber": "2026-9101",
    "lastName": "Testeur", "firstName": "Amina", "sex": "F",
    "birthDate": "2005-03-15", "birthPlace": "Alger",
    "institutionalEmail": "amina.testeur@etu.estin.test",
    "entryYear": 2026,
    "enrollment": {
      "academicYearId": "au-2026-2027",
      "cohortId": "pro-2026-1cs-ia",
      "groupId": "grp-2026-1cs-ia-g1",
      "status": "enrolled"
    }
  }'
# 201 Created, Location: /api/v1/core-data/students/etu-0107
```

```ts
import type { Student, StudentCreate } from '@estin/core-data-contracts';

const body: StudentCreate = {
  registrationNumber: '2026-9101',
  lastName: 'Testeur', firstName: 'Amina', sex: 'F',
  birthDate: '2005-03-15', birthPlace: 'Alger',
  institutionalEmail: 'amina.testeur@etu.estin.test',
  entryYear: 2026,
  enrollment: {
    academicYearId: 'au-2026-2027',
    cohortId: 'pro-2026-1cs-ia',
    groupId: 'grp-2026-1cs-ia-g1',
    status: 'enrolled',
  },
};
const response = await fetch(`${BASE}/students`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
const student = (await response.json()) as Student;
const location = response.headers.get('Location'); // /api/v1/core-data/students/etu-0107
```

Modifier une fiche (seuls les champs fournis changent ; `enrollment` met à jour ou crée
l'inscription de l'année) :

```bash
curl -X PATCH "$BASE/students/etu-0107" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{ "lastName": "Modifié",
        "enrollment": { "academicYearId": "au-2026-2027", "cohortId": "pro-2026-1cs-ia",
                        "groupId": "grp-2026-1cs-ia-g1", "status": "suspended" } }'
```

#### Créer un enseignant

```bash
curl -i -X POST "$BASE/teachers" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{
    "staffNumber": "ENS-9025", "title": "M.",
    "lastName": "Prof", "firstName": "Karim", "sex": "M",
    "institutionalEmail": "karim.prof@estin.test",
    "departmentId": "dep-0002",
    "grade": "MCB", "employmentStatus": "permanent",
    "domains": ["IA", "Données"]
  }'
# 201 Created, Location: /api/v1/core-data/teachers/ens-0025
```

```bash
curl -X PATCH "$BASE/teachers/ens-0025" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{ "grade": "MCA", "domains": ["Cybersécurité"], "active": false }'
```

#### Créer une salle

```bash
curl -i -X POST "$BASE/rooms" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{
    "code": "ZZ-101", "label": "Salle de démonstration",
    "building": "Bloc Z", "floor": 2, "type": "classroom",
    "capacity": 30, "examCapacity": 15,
    "equipment": ["projector", "sound_system"], "accessible": true
  }'
# 201 Created, Location: /api/v1/core-data/rooms/sal-zz-101
```

```bash
curl -X PATCH "$BASE/rooms/sal-zz-101" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{ "code": "ZZ-102", "capacity": 40, "active": false }'
# l’identifiant reste sal-zz-101
```

#### Import CSV (lot 2)

L'import des étudiants en CSV (`dry-run` par défaut, application par upsert sur le matricule) est
livré par le lot 2 du Sprint 2 et documenté dans la section **0.5.0** ci-dessus, ainsi que dans
`platform/core-data/docs/import-etudiants.md`. Les notifications in-app (lot 3) seront documentées
dans leur note dédiée.

### Erreurs courantes

Toutes les erreurs suivent `{ code, message, detail }` (schéma de P3) :

| Statut | Code | Cause | `detail` |
|---|---|---|---|
| `401` | `AUTH_TOKEN_MISSING` | en-tête `Authorization` absent | — |
| `401` | `AUTH_TOKEN_INVALID` / `AUTH_TOKEN_EXPIRED` | jeton illisible, mauvaise signature, émetteur ou expiré | — |
| `403` | `AUTH_FORBIDDEN` | rôle insuffisant (écriture hors `administration`, étudiant sur la liste) | `{ requiredRoles: [...] }` |
| `404` | `RESOURCE_NOT_FOUND` | identifiant inconnu, ou étudiant sans inscription | `{ id: "..." }` |
| `409` | `RESOURCE_CONFLICT` | doublon sur une clé unique (matricule, e-mail, code de salle) | `{ resource, field, value }` |
| `422` | `VALIDATION_FAILED` | corps ou paramètre invalide, référence d'inscription incohérente | `{ fields: [{ path, rule, message }] }` |

```json
{ "code": "VALIDATION_FAILED", "message": "…", "detail": { "fields": [
  { "path": "enrollment.cohortId", "rule": "NOT_ALLOWED", "message": "La promotion n'appartient pas à cette année universitaire." }
] } }
```

### Comportements et limites connues

- Les séquences d'identifiants ne réattribuent jamais un numéro : un échec de transaction peut
  laisser un trou (`etu-0107`, puis `etu-0109`), c'est accepté (ADR-0008).
- Un *seed* (`db:setup`) recharge les 106 étudiants et 24 enseignants de référence et replace les
  séquences : il efface donc les fiches saisies par l'API en développement. Le préserver est
  planifié pour le lot 2.
- Les départements, années universitaires et promotions restent en lecture seule à ce lot.
- `q` reste normalisé en mémoire (passage SQL prévu avec le lot 2, index et `unaccent`).
- L'authentification de démonstration dépend du realm P1, encore à réaligner sur
  `dep-0001`…`dep-0003` ; le script de démonstration local utilise un émetteur de jetons de test.

## 0.3.0 — Sprint 1 (prolongé) (2026-12-01) — service du référentiel

Le service `@estin/core-data-api` remplace la maquette `4011` derrière un contrat **inchangé**
(v0.2.0). Il est en lecture seule, adossé à PostgreSQL (schéma `core_data`) et expose les six
ressources du référentiel sur le port **3333**, sous `/api/v1/core-data`. Les 13 appels de
référence et les erreurs `401`/`403`/`404`/`422` ont été rejoués sur le service avant publication.

### Nouveautés

- Service NestJS 12 + Prisma 7 : départements, années universitaires, promotions, salles,
  enseignants et étudiants (liste + fiche).
- Authentification réelle par `@estin/identity-auth` : guard global fermé par défaut, rôles de P1,
  `@Public()` réservé à `/health`. Les erreurs `AUTH_*` respectent le catalogue de P3.
- Schéma Prisma `core_data` avec migration versionnée et *seed* déterministe depuis
  `platform/core-data/data/` : 106 étudiants, 24 enseignants, 3 départements, 10 promotions,
  12 groupes, 2 années, 21 salles.
- Filtres, pagination, tris, `?ids=` et recherche `q` du contrat ; champs sensibles filtrés par rôle
  (loi 18-07) ; réponses au format exact du contrat.
- 70 tests, dont une non-régression qui compare 13 réponses du service à celles de la maquette
  (`api/test/golden/`).
- Documentation d'exploitation : `platform/core-data/api/README.md` ; décision :
  `docs/adr/0007-service-referentiel.md` (`Proposé`).

### Compatibilité avec la maquette 4011

Le contrat, les chemins, les identifiants et les formes de réponse ne changent pas. Seuls l'hôte,
le port et la vérification du jeton changent :

| Besoin | Maquette 4011 | Service 3333 |
|---|---|---|
| Santé | `GET http://localhost:4011/api/v1/core-data/health` | `GET http://localhost:3333/api/v1/core-data/health` |
| Départements | `GET …/departments`, `GET …/departments/{id}` | idem, port 3333 |
| Années universitaires | `GET …/academic-years`, `GET …/academic-years/{id}` | idem, port 3333 |
| Promotions | `GET …/cohorts`, `GET …/cohorts/{id}` | idem, port 3333 |
| Salles | `GET …/rooms`, `GET …/rooms/{id}` | idem, port 3333 |
| Enseignants | `GET …/teachers`, `GET …/teachers/{id}` | idem, port 3333 |
| Étudiants | `GET …/students`, `GET …/students/{id}` | idem, port 3333 |
| Jeton | maquette, claims non vérifiés | JWT Keycloak P1 vérifié (`iss`, `aud`, `exp`, rôles) |

Les modules peuvent donc remplacer `http://localhost:4011` par `http://localhost:3333` sans
changer leur code, une fois le service démarré et un jeton P1 obtenu.

### Migration d'une équipe métier en 4 étapes

1. **Obtenir un jeton P1** du realm `estin` (compte de test de `platform/identity/docs/comptes-de-test.md`)
   et le placer dans `TOKEN`.
2. **Changer la base URL** : `http://localhost:4011/api/v1/core-data` →
   `http://localhost:3333/api/v1/core-data`. Les chemins, filtres, tris et formes de réponse sont
   identiques.
3. **Vérifier les erreurs** : `401` si le jeton manque ou expire, `403` si le rôle ne permet pas
   l'appel, `404` pour un identifiant inconnu, `422` pour un paramètre invalide. Les corps suivent
   `{ code, message, detail }`.
4. **Retirer la dépendance à la maquette** (ne plus démarrer `4011`) et signaler immédiatement à P2
   toute différence de réponse : le contrat est gelé, une divergence est un incident.

### Exemples par ressource

Prérequis communs (bash) : le service tourne sur `3333` et `TOKEN` contient un jeton du realm
`estin` de P1.

```bash
export BASE=http://localhost:3333/api/v1/core-data
export TOKEN='…'   # access_token Keycloak (realm estin, client estin-dev-cli)
```

Côté TypeScript, le même utilitaire suffit pour les six ressources :

```ts
const BASE = process.env.CORE_DATA_URL ?? 'http://localhost:3333/api/v1/core-data';

async function get<T>(path: string): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    headers: { Authorization: `Bearer ${process.env.TOKEN}` },
  });
  if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
  return (await response.json()) as T;
}
```

#### Départements

```bash
curl -H "Authorization: Bearer $TOKEN" "$BASE/departments"
curl -H "Authorization: Bearer $TOKEN" "$BASE/departments/dep-0002"
```

```ts
import type { Department } from '@estin/core-data-contracts';
const departments = await get<{ data: Department[] }>('/departments');
const ia = await get<Department>('/departments/dep-0002');
```

#### Années universitaires

```bash
curl -H "Authorization: Bearer $TOKEN" "$BASE/academic-years"
curl -H "Authorization: Bearer $TOKEN" "$BASE/academic-years/au-2026-2027"
```

```ts
import type { AcademicYear } from '@estin/core-data-contracts';
const years = await get<{ data: AcademicYear[] }>('/academic-years');
const current = await get<AcademicYear>('/academic-years/au-2026-2027');
```

#### Promotions

```bash
curl -H "Authorization: Bearer $TOKEN" \
  "$BASE/cohorts?academicYearId=au-2026-2027&level=3CS&departmentId=dep-0002"
curl -H "Authorization: Bearer $TOKEN" "$BASE/cohorts/pro-2026-3cs-ia"
```

```ts
import type { Cohort, CohortPage } from '@estin/core-data-contracts';
const page = await get<CohortPage>('/cohorts?academicYearId=au-2026-2027&level=3CS&departmentId=dep-0002');
const cohort = await get<Cohort>('/cohorts/pro-2026-3cs-ia');
```

#### Salles

```bash
curl -H "Authorization: Bearer $TOKEN" "$BASE/rooms?pageSize=100"
curl -H "Authorization: Bearer $TOKEN" "$BASE/rooms/sal-c101"
```

```ts
import type { Room, RoomPage } from '@estin/core-data-contracts';
const rooms = await get<RoomPage>('/rooms?pageSize=100');
const room = await get<Room>('/rooms/sal-c101');
```

#### Enseignants

```bash
curl -H "Authorization: Bearer $TOKEN" "$BASE/teachers?departmentId=dep-0002"
curl -H "Authorization: Bearer $TOKEN" "$BASE/teachers/ens-0009"
```

```ts
import type { Teacher, TeacherPage } from '@estin/core-data-contracts';
const teachers = await get<TeacherPage>('/teachers?departmentId=dep-0002');
const head = await get<Teacher>('/teachers/ens-0009');
```

#### Étudiants

```bash
curl -H "Authorization: Bearer $TOKEN" \
  "$BASE/students?level=3CS&departmentId=dep-0002"
curl -H "Authorization: Bearer $TOKEN" "$BASE/students/etu-0083"
```

```ts
import type { Student, StudentPage } from '@estin/core-data-contracts';
const students = await get<StudentPage>('/students?level=3CS&departmentId=dep-0002');
const student = await get<Student>('/students/etu-0083'); // sans birthDate pour teacher
```

### Erreurs courantes

Toutes les erreurs suivent `{ code, message, detail }` (schéma de P3) :

| Statut | Code | Cause | `detail` |
|---|---|---|---|
| `401` | `AUTH_TOKEN_MISSING` | en-tête `Authorization` absent | — |
| `401` | `AUTH_TOKEN_INVALID` / `AUTH_TOKEN_EXPIRED` | jeton illisible, mauvaise signature, émetteur ou expiré | — |
| `403` | `AUTH_FORBIDDEN` | rôle insuffisant (ex. étudiant sur la liste des étudiants) | `{ requiredRoles: [...] }` |
| `404` | `RESOURCE_NOT_FOUND` | identifiant inconnu, ou étudiant sans inscription | `{ id: "..." }` |
| `422` | `VALIDATION_FAILED` | paramètre de liste inconnu, format ou borne invalide | `{ fields: [{ path, rule, message }] }` |

```json
{ "code": "VALIDATION_FAILED", "message": "…", "detail": { "fields": [
  { "path": "query.pageSize", "rule": "MAX", "message": "…" }
] } }
```

### Comportements et limites connues

- `?ids=` conserve l'ordre demandé ; un `sort` explicite l'emporte.
- Tri par défaut : `lastName` (étudiants, enseignants), `code` (salles, promotions),
  `id` (départements, contrat silencieux). Les années sont renvoyées de la plus récente à la plus
  ancienne.
- `q` ignore casse et accents mais est normalisé **en mémoire** après une requête par liste.
  Acceptable au volume actuel ; le passage en SQL (`unaccent`) est prévu au Sprint 3.
- La fiche étudiant projette l'inscription la plus récente ; sans inscription, `404`.
- Lecture seule : aucune écriture, aucun historique au Sprint 1.
- L'authentification de démonstration dépend du realm P1 : il porte encore `dep-cp`/`dep-ia`/`dep-cyb`
  au lieu de `dep-0001`…`dep-0003` (demande P1 ouverte).
- Le branchement dans l'API hôte et le Compose de P3 reste à faire ; en attendant, le service
  s'appelle directement sur `3333`.

## 0.2.0 — Sprint 0 (2026-10-29) — brouillon publié

Alignement sur P1 (identité) et P3 (erreurs, espace de travail). Le contrat reste un brouillon
jusqu'à la fin du Sprint 0 : les changements ci-dessous sont cassants par rapport à la 0.1.0, ce
qui est admis avant la publication de la v1.

### Changements cassants (par rapport à 0.1.0)

- Départements : `dep-cp`, `dep-ia`, `dep-cyb` → **`dep-0001`, `dep-0002`, `dep-0003`**
  (même valeur que le claim `department_id` de P1). Les autres identifiants ne changent pas.
- Rôle `department_head` → **`department-head`** (code de P1).
- Erreurs au format commun de P3, codes du catalogue : `UNAUTHENTICATED` → `AUTH_TOKEN_MISSING`,
  `FORBIDDEN` → `AUTH_FORBIDDEN`, `NOT_FOUND` → `RESOURCE_NOT_FOUND`, paramètre invalide
  `400 VALIDATION_ERROR` → **`422 VALIDATION_FAILED`** avec `detail.fields[]`.
- `birthDate` et `birthPlace` ne sont plus renvoyés au `department-head` (seulement à
  `administration` et à l'étudiant lui-même).

### Nouveautés

- Paquet **`@estin/core-data-contracts`** : types générés (`Student`, `Teacher`, `Cohort`, `Room`…,
  `paths`, `operations`), `CORE_DATA_API_PREFIX`, `CORE_DATA_ID_PATTERNS`.
- Contrat source dans `contracts/source/` ; `contracts/referentiel.openapi.yaml` (même chemin
  qu'avant) est désormais généré et autonome (schéma d'erreur de P3 intégré).
- Maquette « données » : lit les claims `person_id`, `roles`, `department_id`, `exp` de P1 ;
  `mock/token.mjs <identifiant>` fabrique un jeton de maquette au format de P1.
- Schéma Prisma préliminaire du schéma PostgreSQL `core_data` (inscriptions annuelles séparées).
- Tests (29 + Prisma) exécutés par `pnpm verifier` et la CI.

### Exemple d'utilisation (module backend)

```ts
// package.json du module : "@estin/core-data-contracts": "workspace:*"
import { CORE_DATA_ID_PATTERNS, type Student } from '@estin/core-data-contracts';

if (!CORE_DATA_ID_PATTERNS.student.test(dto.studentId)) { /* refuser : 422 VALIDATION_FAILED */ }
const res = await fetch(`${coreDataUrl}/students/${dto.studentId}`, { headers: { Authorization: auth } });
const student = (await res.json()) as Student; // pas de birthDate pour un enseignant
```


## 0.1.0 — Sprint 0 (2026-10-29) — brouillon publié

Première publication du référentiel en lecture. **Brouillon** : le contrat peut encore évoluer
jusqu'à la fin du Sprint 0 (validation du modèle en comité, format du JWT de P1). Ensuite, il ne
change plus sans préavis (règle de stabilité).

### Nouveautés

- Contrat OpenAPI 3.1 `GET /api/v1/core-data/…` : `students`, `teachers`, `cohorts`, `rooms`,
  `departments`, `academic-years` (liste et fiche), pagination, filtres, tri, lecture groupée `ids`.
- Jeu de données fictives : 106 étudiants, 24 enseignants, 3 départements, 10 promotions (12 groupes),
  2 années universitaires, 21 salles.
- Deux maquettes : Prism (port 4010) et maquette alimentée par les données (port 4011).
- Convention d'identifiants `etu-NNNN`, `ens-NNNN`… (ADR-0004, `Proposé`).

### Exemple d'utilisation (équipe PFE)

```bash
node platform/core-data/mock/server.mjs
# Étudiants de 3CS en cybersécurité, puis les encadrants possibles du même département
curl -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/students?level=3CS&departmentId=dep-0003"
curl -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/teachers?departmentId=dep-0003&employmentStatus=permanent"
```

Le module PFE ne stocke que `studentId` et `supervisorId` (ex. `etu-0091`, `ens-0018`) et relit
les noms via `GET /students?ids=…` et `GET /teachers?ids=…`.

### Limites connues

- Sécurité provisoire : rôles proposés par P2 en attendant ceux de P1 ; jeton non vérifié par les maquettes.
- Format d'erreur : copie locale du schéma `Error`, à remplacer par celui publié par P3.
- Pas d'écriture, pas d'historique des inscriptions, pas de matières (voir le modèle).

## 0.5.0 (proposé) — Sprint 3, lot 2 (2026-12-19) — Import CSV étudiants

### Nouveautés
- POST /api/v1/core-data/imports/students : import CSV d'étudiants + inscriptions annuelles (réservé dministration).
  - dryRun=true|false (d?faut false), mode=partial|atomic (défaut partial), ileName optionnel.
  - Corps 	ext/csv (UTF-8, BOM toléré, séparateur ; ou ,, guillemets doubles), limites 5 Mo / 5000 lignes.
  - Upsert par 
egistrationNumber (idempotent) ; identifiant interne etu-NNNN jamais réattribué.
  - Rapport ligne par ligne (line, column, code, message) ; compteurs createdRows/updatedRows/skippedRows/errorCount.
  - mode=atomic : rollback complet si erreur ; mode=partial : applique les lignes valides.
- GET /api/v1/core-data/imports/{importId} : consultation du rapport (404 si inconnu).
- Traçabilité : table core_data.import_jobs (imp-NNNN) + migration additive.

### Performance (index additifs)
- students(entry_year), enrollments(academic_year_id, status), 	eachers(active), 
ooms(active).

### Docs / preuves
- ADR : docs/adr/0009-import-csv-etudiants.md (Proposé).
- Guide : platform/core-data/docs/import-etudiants.md.
- Fixtures : platform/core-data/data/fixtures/import/students-valid.csv, students-invalid.csv, students-1000.csv.
- Fragment OpenAPI pour Lot 1 : platform/core-data/docs/import-openapi-fragment.yaml (contrat non modifié ici).
- Snippet démo : platform/core-data/docs/import-demo-snippet.md.

### Compatibilité
- Aucun changement des 12 lectures ni des écritures v1.0.0 existantes ; ajout de routes additive.
- Aucune nouvelle dépendance npm ; parseur CSV interne.
