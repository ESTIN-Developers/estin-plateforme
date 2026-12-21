# Import CSV des étudiants (Lot 2, P2)

Ce document décrit l'import en masse des étudiants dans le référentiel (`@estin/core-data-api`).
L'import est réservé au rôle `administration` et s'appuie sur les mêmes règles que la création
unitaire (`POST /students`). Aucune donnée réelle (loi 18-07) : les exemples utilisent des
données fictives.

## Endpoints

- `POST /api/v1/core-data/imports/students`
  - corps : `text/csv`
  - paramètres : `dryRun` (`true|false`, défaut `false`), `mode` (`partial|atomic`, défaut `partial`), `fileName` (optionnel)
  - réponse : `200` avec un rapport `ImportReport`
- `GET /api/v1/core-data/imports/{importId}`
  - réponse : `200` avec le rapport stocké ; `404 RESOURCE_NOT_FOUND` si inconnu

Accès : `administration` uniquement. Sans jeton : `401`. Autre rôle : `403 AUTH_FORBIDDEN`.

## Format CSV

- Encodage UTF-8 (BOM UTF-8 accepté).
- Séparateur auto-détecté : `;` ou `,`.
- Guillemets doubles `"..."` supportés, échappement `""`.
- Retours ligne `\n` ou `\r\n`.
- 1 ligne d'en-tête obligatoire.
- Limites : fichier non vide, **5 Mo** max, **5 000 lignes** de données max.

### Colonnes

| Colonne | Obligatoire | Règle |
|---|---|---|
| `registrationNumber` | oui | `^[0-9]{4}-[0-9]{4}$`, cohérent avec `entryYear` |
| `lastName` | oui | texte non vide |
| `firstName` | oui | texte non vide |
| `lastNameAr` | non | texte |
| `firstNameAr` | non | texte |
| `sex` | oui | `F` ou `M` |
| `birthDate` | oui | `YYYY-MM-DD`, date réelle entre 1900 et aujourd'hui |
| `birthPlace` | oui | texte non vide |
| `institutionalEmail` | oui | e-mail valide, unique |
| `entryYear` | oui | entier 2000-2100, égal aux 4 premiers chiffres du matricule |
| `academicYearId` | oui | année existante (ex. `au-2026-2027`) |
| `cohortId` | oui | promotion existante |
| `groupId` | oui | groupe appartenant à la promotion |
| `status` | oui | `enrolled`, `suspended`, `withdrawn`, `graduated` |

### Exemple

```csv
registrationNumber;lastName;firstName;lastNameAr;firstNameAr;sex;birthDate;birthPlace;institutionalEmail;entryYear;academicYearId;cohortId;groupId;status
2022-0001;Ouali;Karim;والي;كريم;M;2003-07-01;Alger;karim.ouali@etu.estin.test;2022;au-2026-2027;pro-2026-3cs-ia;grp-2026-3cs-ia-g1;enrolled
2022-0002;Bensaid;Lina;بن سعيد;لينة;F;2003-11-12;Bejaia;lina.bensaid@etu.estin.test;2022;au-2026-2027;pro-2026-3cs-ia;grp-2026-3cs-ia-g1;enrolled
```

## Modes

- `dryRun=true` : valide tout le fichier et calcule les compteurs, **sans écrire** dans `students` ni `enrollments`. Le rapport est enregistré.
- `dryRun=false&mode=partial` (défaut) : applique les lignes valides, ignore les lignes invalides, rapporte les erreurs.
- `dryRun=false&mode=atomic` : tout ou rien ; à la première erreur, aucune ligne n'est appliquée (rollback complet).

## Comportement métier

- **Upsert par `registrationNumber`** : matricule absent => création (identifiant `etu-NNNN` généré par séquence) ; matricule présent => mise à jour de l'identité et upsert de l'inscription de l'année indiquée.
- **Idempotence** : réimporter le même fichier ne crée pas de doublon ; les lignes existantes sont comptées en `updatedRows`.
- **Cohérence** : la promotion doit appartenir à l'année ; le groupe doit appartenir à la promotion.
- **Doublons fichier** : deux lignes avec le même matricule ou le même e-mail dans le même import sont signalées en erreur.
- **Conflits existants** : e-mail déjà utilisé par un autre matricule => erreur ligne.
- **Aucune suppression** : l'import ne supprime jamais de fiche.

## Rapport

```json
{
  "data": {
    "id": "imp-0001",
    "dryRun": false,
    "mode": "partial",
    "status": "completed",
    "fileName": "etudiants.csv",
    "totalRows": 10,
    "createdRows": 8,
    "updatedRows": 1,
    "skippedRows": 1,
    "errorCount": 1,
    "errors": [
      {
        "line": 4,
        "column": "institutionalEmail",
        "code": "FORMAT",
        "message": "Adresse électronique invalide."
      }
    ]
  }
}
```

Codes d'erreur de ligne : `REQUIRED`, `TYPE`, `FORMAT`, `MIN_LENGTH`, `MAX_LENGTH`, `MINIMUM`,
`MAXIMUM`, `NOT_ALLOWED`.

Statuts du rapport : `completed` (traitement terminé, y compris avec lignes rejetées en mode
`partial`), `failed` (échec atomique / aucune ligne appliquée), `validated` (dry-run).

## Limites

- 5 000 lignes de données maximum.
- 5 Mo maximum.
- Import synchrone.
- Pas de stockage du fichier source dans ce lot (lot fichiers séparé).

## Erreurs HTTP

- `422` `VALIDATION_FAILED` : corps vide, CSV invalide, en-têtes manquants, limite dépassée (avec `detail.fields[]`).
- `401` `AUTH_TOKEN_*` : jeton absent/invalide/expiré.
- `403` `AUTH_FORBIDDEN` : rôle non `administration`.
- `404` `RESOURCE_NOT_FOUND` : import inconnu (`GET`).

Les erreurs HTTP utilisent le format commun `{ code, message, detail }`. Le corps de la requête est accepté en `text/csv` (et `text/plain` par l'implémentation).

## Exemple curl

```bash
curl -X POST "http://localhost:3333/api/v1/core-data/imports/students?dryRun=true&mode=partial&fileName=etudiants.csv" \
  -H "Authorization: Bearer $TOKEN_ADMIN" \
  -H "Content-Type: text/csv" \
  --data-binary @platform/core-data/data/fixtures/import/students-valid.csv
```
