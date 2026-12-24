# Import CSV des étudiants

- **Statut** : proposition P2, livrée avec le lot 2 du Sprint 2
- **Décision** : [ADR-0009](../../../docs/adr/0009-import-csv-etudiants.md) (`Proposé`)
- **Opérations** : `POST /api/v1/core-data/imports/students`,
  `GET /api/v1/core-data/imports/{importId}`
- **Rôle** : `administration` uniquement
- **Contrat** : opérations d'import intégrées dans `contracts/source/referentiel.openapi.yaml` (v1.0.0)

L'import permet à la scolarité de charger une liste d'étudiants en CSV, de la simuler (dry-run),
puis de l'appliquer. Il réutilise la validation et la transaction étudiant + inscription du
lot 1 ; il ne duplique ni les règles métier ni l'accès aux tables.

## Format du fichier

- Encodage UTF-8 ; un BOM UTF-8 initial est toléré.
- Séparateur `;` ou `,`, détecté automatiquement sur la première ligne.
- Retours de ligne `\r\n` ou `\n`.
- Guillemets `"` autour des champs contenant le séparateur, un guillemet ou un retour à la ligne ;
  un guillemet interne s'écrit `""`.
- Première ligne = en-têtes. Les noms d'en-têtes sont sensibles à la casse.
- Toute colonne inconnue est refusée : une nouvelle colonne passe par le PO et une évolution du
  contrat.
- Les lignes vides en fin de fichier sont ignorées.
- Limites : **5 000 lignes de données** et **5 Mo** par requête.

### Colonnes

| Colonne | Obligatoire | Règle |
|---|---|---|
| `registrationNumber` | oui | `^[0-9]{4}-[0-9]{4}$`, cohérent avec `entryYear` |
| `lastName` | oui | texte non vide, 100 caractères au plus |
| `firstName` | oui | texte non vide, 100 caractères au plus |
| `lastNameAr` | non | texte, 100 caractères au plus |
| `firstNameAr` | non | texte, 100 caractères au plus |
| `sex` | oui | `F` ou `M` |
| `birthDate` | oui | `AAAA-MM-JJ`, date réelle, entre 1900 et aujourd'hui |
| `birthPlace` | oui | texte non vide, 100 caractères au plus |
| `institutionalEmail` | oui | e-mail valide, unique |
| `entryYear` | oui | entier 2000-2100, cohérent avec le matricule |
| `academicYearId` | oui | année existante (`au-2026-2027`) |
| `cohortId` | oui | promotion existante |
| `groupId` | oui | groupe existant, appartenant à la promotion |
| `status` | oui | `enrolled`, `suspended`, `withdrawn`, `graduated` |

### Exemple

```csv
registrationNumber;lastName;firstName;sex;birthDate;birthPlace;institutionalEmail;entryYear;academicYearId;cohortId;groupId;status
2026-9101;Ouali;Karim;M;2003-07-01;Alger;karim.ouali@import.estin.test;2026;au-2026-2027;pro-2026-1cs-ia;grp-2026-1cs-ia-g1;enrolled
2026-9102;Benali;Amina;F;2004-02-12;Oran;amina.benali@import.estin.test;2026;au-2026-2027;pro-2026-1cs-ia;grp-2026-1cs-ia-g1;enrolled
```

## Appel

```bash
BASE=http://localhost:3333/api/v1/core-data
TOKEN='…' # jeton administration du realm estin

# 1. Dry-run (défaut) : aucun écrit dans students/enrollments
curl -X POST "$BASE/imports/students?fileName=rentree-2026.csv" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: text/csv; charset=utf-8" \
  --data-binary @students.csv

# 2. Application partielle : lignes valides appliquées, autres ignorées
curl -X POST "$BASE/imports/students?dryRun=false&mode=partial" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: text/csv; charset=utf-8" \
  --data-binary @students.csv

# 3. Application atomique : tout ou rien
curl -X POST "$BASE/imports/students?dryRun=false&mode=atomic" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: text/csv; charset=utf-8" \
  --data-binary @students.csv

# 4. Relecture du rapport
curl -H "Authorization: Bearer $TOKEN" "$BASE/imports/imp-0001"
```

Paramètres :

| Paramètre | Valeurs | Défaut | Effet |
|---|---|---|---|
| `dryRun` | `true`, `false` | `true` | valide et compte sans écrire dans les tables métier |
| `mode` | `partial`, `atomic` | `partial` | application partielle ou tout-ou-rien |
| `fileName` | texte | `students.csv` | nom de fichier enregistré pour l'audit |

## Réponse

Toutes les réponses d'import sont enveloppées dans `data` :

```json
{
  "data": {
    "id": "imp-0001",
    "fileName": "rentree-2026.csv",
    "dryRun": true,
    "mode": "partial",
    "status": "completed",
    "totalRows": 10,
    "createdRows": 8,
    "updatedRows": 1,
    "skippedRows": 1,
    "errorCount": 2,
    "errors": [
      {
        "line": 4,
        "column": "cohortId",
        "code": "COHORT_NOT_FOUND",
        "message": "La promotion est inconnue."
      }
    ],
    "createdAt": "2026-12-15T09:00:00.000Z",
    "finishedAt": "2026-12-15T09:00:01.000Z"
  }
}
```

- `line` : numéro de ligne du fichier source (l'en-tête est la ligne 1, la première donnée la
  ligne 2).
- `column` : nom de colonne CSV concerné.
- `code` : code stable listé ci-dessous.
- `createdRows` / `updatedRows` : lignes créées ou mises à jour (réellement en apply ; simulées en
  dry-run).
- `skippedRows` : lignes distinctes en erreur ; `errorCount` : nombre total d'erreurs.
- `errors` : tableau vide si tout est valide.

## Modes et idempotence

- **Dry-run** : toutes les lignes sont validées et comptées ; aucune écriture dans `students` ni
  `enrollments`. Le job est enregistré pour audit.
- **`mode=partial`** : les lignes valides sont appliquées par lots ; les lignes invalides sont
  ignorées et listées.
- **`mode=atomic`** : une transaction pour tout le fichier ; à la première erreur, rollback
  complet. Le rapport est enregistré avec le statut `failed`, sans écriture métier.
- **Upsert** : le matricule identifie l'étudiant. Absent → création ; présent → mise à jour de
  l'identité et upsert de l'inscription `(studentId, academicYearId)`. Un second import du même
  fichier ne crée aucun doublon.
- **Conflit d'e-mail** : un e-mail déjà utilisé par un autre matricule est une erreur de ligne
  (`EMAIL_CONFLICT`), jamais une réaffectation silencieuse.

## Codes d'erreur

### Erreurs de fichier (`422 VALIDATION_FAILED`, `detail.fields[]`)

| Code | Cause |
|---|---|
| `FILE_EMPTY` | corps vide ou aucune ligne de données |
| `FILE_TOO_LARGE` | corps supérieur à 5 Mo |
| `TOO_MANY_ROWS` | plus de 5 000 lignes de données |
| `HEADER_MISSING` | en-tête obligatoire absent |
| `HEADER_NOT_ALLOWED` | colonne inconnue |
| `CONTENT_TYPE` | corps qui n'est pas `text/csv` |
| `CSV_INVALID` | structure CSV illisible (guillemet non fermé, etc.) |

### Erreurs de ligne (`errors[]` du rapport)

| Code | Cause |
|---|---|
| `REQUIRED` | champ obligatoire vide |
| `FORMAT` | format invalide (date, matricule, e-mail, entier) |
| `NOT_ALLOWED` | valeur hors énumération (`sex`, `status`) |
| `INCOMPLETE_ROW` | la ligne contient moins de valeurs que l'en-tête |
| `TOO_MANY_COLUMNS` | la ligne contient plus de valeurs que l'en-tête |
| `REGISTRATION_YEAR_MISMATCH` | les 4 premiers chiffres du matricule ne correspondent pas à `entryYear` |
| `DUPLICATE_IN_FILE` | matricule ou e-mail présent plusieurs fois dans le fichier |
| `ACADEMIC_YEAR_NOT_FOUND` | `academicYearId` inconnu |
| `COHORT_NOT_FOUND` | `cohortId` inconnu |
| `COHORT_YEAR_MISMATCH` | la promotion n'appartient pas à l'année |
| `GROUP_NOT_FOUND` | `groupId` inconnu |
| `GROUP_COHORT_MISMATCH` | le groupe n'appartient pas à la promotion |
| `EMAIL_CONFLICT` | e-mail déjà utilisé par un autre étudiant |
| `UNEXPECTED` | erreur inattendue lors de l'application d'une ligne (mode partiel) |

## Audit et conservation

Chaque tentative crée un `ImportJob` dans `core_data.import_jobs` :

- `id` (`imp-NNNN`), `fileName`, `dryRun`, `mode`, `status`, `totalRows`, `createdRows`,
  `updatedRows`, `skippedRows`, `errorCount`, `errors` (JSONB), `requestedBy`, `createdAt`,
  `finishedAt`.
- `status` : `pending`, `completed` ou `failed`.
- Le rapport est relisible via `GET /imports/{importId}` tant que le job existe.

## Performance et index

Mesures locales sur PostgreSQL 18.6 (Docker, base peuplée par `db:setup`) :

| Mesure | Résultat |
|---|---|
| Import de 1 000 lignes (`dryRun=false`, `mode=partial`) | **6 039 ms** (test automatisé, seuil 10 s) |
| `students(entry_year)` — plan forcé sans/avec index | `Seq Scan` → `Bitmap Index Scan` |
| `enrollments(academic_year_id, status)` — plan forcé sans/avec index | `Seq Scan` → `Bitmap Index Scan` |
| `teachers(active)` — plan forcé sans/avec index | `Seq Scan` → `Index Scan` |

La migration additive `20261215100000_perf_indexes` ajoute ces index ainsi que
`rooms(active)` ; `import_jobs(created_at)` est créé par la migration d'import. Au volume du
*seed* (106 étudiants, 24 enseignants), le planificateur préfère un `Seq Scan` ; les plans
« avec index » ci-dessus sont obtenus avec `enable_seqscan=off` pour prouver que les index sont
utilisables. Ils prennent le relais dès que les volumes augmentent.

La recherche `q` reste normalisée en mémoire après une requête par liste : l'extension
`unaccent` est présente dans `pg_available_extensions` mais n'est pas installée sur la base de
développement, et l'activer demanderait une migration hors du périmètre du lot. Le passage en SQL
(`unaccent`, index) reste planifié pour un prochain sprint.

## Limites connues

- Pas de fichier Excel natif : la scolarité exporte en CSV UTF-8.
- Pas de suppression physique : un étudiant retiré d'une liste doit être passé en
  `suspended`/`withdrawn` par une ligne explicite.
- Le format reste volontairement simple ; toute colonne supplémentaire passe par le PO.
