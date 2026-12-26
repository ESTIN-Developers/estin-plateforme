# ADR-0009 — Import CSV des étudiants

- **Statut** : Proposé
- **Date** : 2026-12-19
- **Proposé par** : P2 — Noyau de données (Lot 2, Sprint 3)
- **Équipes impactées** : P1 (rôles), P3 (API hôte), scolarité (consommateur), Lot 1 P2 (intégration du contrat OpenAPI)

## Contexte

La scolarité doit pouvoir inscrire en masse une liste d'étudiants (besoin A2-05). La création
unitaire existe (ADR-0008, contrat v1.0.0) mais ne couvre pas l'import d'une promotion complète.
Le référentiel reste l'unique source de vérité : aucun module n'écrit directement dans
`core_data`, et l'import s'appuie sur les mêmes règles de validation que les écritures unitaires.

Le contrat OpenAPI est édité par le Lot 1. Ce lot livre l'implémentation et des fragments de
schéma/paths à intégrer dans `contracts/source/`, sans modifier lui-même les fichiers de contrat.

## Options envisagées

1. **Créer les étudiants un par un depuis le client** — simple, mais N appels, pas de rapport
   global, pas de mode atomique, et mauvaise ergonomie pour des centaines de lignes.
2. **Endpoint d'import CSV côté API référentiel** — une seule opération, validation homogène,
   rapport ligne par ligne, et réutilisation des contrôles métier existants.
3. **Import asynchrone par file** — adapté aux très gros volumes, mais ajoute une infrastructure
   (jobs, polling) hors du besoin actuel et hors Sprint 3.

## Décision

Option 2. L'import est exposé par le service référentiel (préfixe `/api/v1/core-data`) :

- `POST /imports/students` : importe un fichier CSV d'étudiants et d'inscriptions annuelles.
- `GET /imports/{importId}` : relit le rapport d'un import.

Les deux opérations sont réservées au rôle `administration` (`x-estin-roles: [administration]`).
Un appel sans jeton renvoie `401` ; un rôle non autorisé renvoie `403 AUTH_FORBIDDEN`.

### Transport et format

- Corps de requête : `text/csv` (contenu brut du fichier).
- Paramètres de requête :
  - `dryRun` (`boolean`, défaut `false`) : valide sans écrire les tables métier.
  - `mode` (`partial` | `atomic`, défaut `partial`) : stratégie d'application.
  - `fileName` (optionnel) : nom du fichier, conservé dans le rapport.
- Encodage : UTF-8 ; un BOM UTF-8 en début de fichier est accepté et ignoré.
- Séparateur : `;` ou `,`, détecté automatiquement à partir de l'en-tête.
- Guillemets CSV doubles (`"`) supportés, avec échappement par doublement (`""`) ; retours
  chariot `\r\n` et `\n` supportés.
- Limites : fichier non vide, taille maximale **5 Mo**, **5 000 lignes** de données maximum
  (hors en-tête). Au-delà, la requête est refusée en `422 VALIDATION_FAILED`.

### Colonnes

Colonnes obligatoires : `registrationNumber`, `lastName`, `firstName`, `sex`, `birthDate`,
`birthPlace`, `institutionalEmail`, `entryYear`, `academicYearId`, `cohortId`, `groupId`,
`status`. Colonnes optionnelles : `lastNameAr`, `firstNameAr`.

Les règles sont les mêmes que pour la création unitaire : matricule `AAAA-NNNN` cohérent avec
`entryYear`, e-mail valide, date `AAAA-MM-JJ` réelle (1900 à aujourd'hui), sexe `F`/`M`,
statut d'inscription `enrolled|suspended|withdrawn|graduated`, identifiants de référence
existants (`academicYearId`, `cohortId`, `groupId`), groupe appartenant à la promotion,
promotion appartenant à l'année indiquée.

### Validation et rapport

Le parseur CSV est implémenté sans dépendance npm. La validation est effectuée ligne par ligne ;
les erreurs sont accumulées dans le rapport avec le numéro de ligne CSV (en-tête = ligne 1),
la colonne concernée, un code de règle (`REQUIRED`, `FORMAT`, `TYPE`, `MIN_LENGTH`,
`MAX_LENGTH`, `MINIMUM`, `MAXIMUM`, `NOT_ALLOWED`) et un message en français.

Les doublons sont détectés : doublon de matricule ou d'e-mail dans le fichier, et conflit avec
une donnée existante. Un identifiant d'étudiant n'est jamais réattribué ; l'import utilise un
upsert par `registrationNumber` (création si absent, mise à jour de l'identité et de
l'inscription annuelle si présent).

Réponse (rapport) :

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
      { "line": 4, "column": "institutionalEmail", "code": "FORMAT", "message": "Adresse électronique invalide." }
    ]
  }
}
```

### Modes

- `dryRun=true` : aucune écriture dans les tables métier (`students`, `enrollments`). Le service
  valide et calcule les compteurs ; le job d'import peut être enregistré pour traçabilité.
- `dryRun=false`, `mode=partial` : les lignes valides sont appliquées ; les lignes en erreur sont
  ignorées et rapportées. Les créations/mises à jour valides sont commitées.
- `dryRun=false`, `mode=atomic` : tout ou rien. À la première erreur de validation ou de
  contrainte, aucune ligne n'est appliquée (rollback complet) et le rapport décrit l'erreur.

### Idempotence

Réimporter le même fichier ne crée pas de doublon : la clé métier est `registrationNumber`. Une
ligne déjà présente est mise à jour (identité + inscription de l'année indiquée) ; le compteur
`updatedRows` l'indique. Les identifiants internes `etu-NNNN` ne sont pas réutilisés et ne sont
pas modifiés par une mise à jour.

### Audit et traçabilité

Chaque exécution crée un enregistrement `ImportJob` (`imp-NNNN`) contenant : nom de fichier,
demandeur (`requestedBy` = `person_id` du jeton), mode, dry-run, compteurs, erreurs (JSONB),
dates de création et de fin. Le rapport est relisible par `GET /imports/{importId}`.
Aucune donnée sensible n'est ajoutée au-delà de ce que contient déjà le référentiel ; les
fichiers source ne sont pas stockés par ce lot (le stockage de fichiers relève du lot fichiers).

### Limites connues

- Import synchrone (adapté au plafond de 5 000 lignes / 5 Mo).
- Pas de suppression par import (le référentiel ne supprime pas physiquement).
- Le contrat OpenAPI v1.0.0 doit être complété par le Lot 1 avec les fragments fournis ; ce lot
  n'édite pas `contracts/`.

## Conséquences

- Ajout d'une migration additive Prisma (`ImportJob` + index de performance).
- Ajout d'un module NestJS `imports` dans `platform/core-data/api`.
- Réutilisation des briques existantes (`PayloadReader`, `ids`, `errors`, `http`, `mappers`,
  transaction étudiant+inscription) sans duplication.
- Les tests existants (114) et les 13 golden ne doivent pas changer.
- Le Lot 1 intègre les fragments OpenAPI et met à jour le script de démo.
- L'ADR reste `Proposé` jusqu'à validation du comité d'architecture.
