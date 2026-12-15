# ADR-0009 - Import CSV des étudiants

- **Statut** : Proposé
- **Date** : 2026-12-15
- **Proposé par** : P2 - Noyau de données
- **Équipes impactées** : P2 (service du référentiel), lot 1 du Sprint 2 (éditeur du contrat),
  lot 3 (conformité et rôles), scolarité (format et exploitation du rapport), P3 (API hôte,
  Docker Compose, CI)

## Contexte

La scolarité reçoit chaque année des listes d'étudiants au format CSV ou Excel. Le lot 1 a livré
l'écriture d'un étudiant et de son inscription annuelle (`POST`/`PATCH /students`, contrat
v1.0.0). Saisir une promotion entière fiche par fiche reste impossible à l'échelle d'une rentrée.

Le besoin A2-05 demande un import en masse avec :

- un **dry-run** qui valide et compte sans écrire dans les tables métier ;
- une **application** qui crée les étudiants absents et met à jour les existants ;
- un **rapport d'erreurs ligne par ligne** exploitable par la scolarité ;
- l'**idempotence** (rejouer le même fichier ne crée pas de doublon) ;
- des **limites** explicites pour protéger le service.

Le référentiel reste l'unique source de vérité : l'import passe par le service P2, sous contrat
OpenAPI, et réutilise la validation et la transaction étudiant + inscription du lot 1. Aucune
donnée réelle n'est acceptée (loi 18-07) : les fixtures et exemples sont fictifs.

## Options envisagées

1. **Import par un script SQL ou un accès direct à PostgreSQL** - rapide à écrire, mais contourne
   le contrat, les rôles de P1 et la validation commune ; la scolarité dépendrait du schéma
   interne de P2. Rejeté.
2. **Import multipart avec un fichier attaché** - plus proche d'un formulaire web, mais impose un
   parseur multipart et des dépendances supplémentaires. Rejeté pour ce lot.
3. **Import par corps `text/csv` brut, avec paramètres de requête** - aucun fichier multipart,
   aucun parseur CSV externe, compatible avec un appel `curl` ou `fetch` ; le rapport est un objet
   JSON. **Retenu.**

## Décision

Option 3. Le service expose deux opérations réservées à `administration`
(`x-estin-roles: [administration]`) :

| Méthode | Chemin | Réponse | Effet |
|---|---|---|---|
| `POST` | `/api/v1/core-data/imports/students` | `200` + rapport | dry-run (défaut) ou application selon `dryRun` |
| `GET` | `/api/v1/core-data/imports/{importId}` | `200` + rapport | relecture d'un rapport enregistré |

### Transport et format

- Corps `text/csv`, UTF-8 ; le BOM UTF-8 initial est toléré et retiré.
- Séparateur `;` ou `,`, détecté automatiquement sur la première ligne hors guillemets.
- Fin de ligne `\r\n` ou `\n`.
- Guillemets `"` pour les champs contenant le séparateur, un guillemet ou un retour à la ligne ;
  guillemet échappé par `""`.
- La première ligne contient les en-têtes. Les colonnes attendues sont décrites dans
  `platform/core-data/docs/import-etudiants.md`.
- Paramètres de requête : `dryRun=true|false` (défaut `true`), `mode=partial|atomic`
  (défaut `partial`), `fileName` (nom de fichier contrôlé, défaut `students.csv`).
- Limites : **5 000 lignes de données** et **5 Mo** par requête.

### Modes

- `dryRun=true` : toutes les lignes sont validées ; les compteurs et erreurs sont calculés ;
  aucune écriture dans `students` ni `enrollments`. Le job est enregistré pour audit.
- `dryRun=false` : les lignes valides sont appliquées.
  - `mode=atomic` : une seule transaction pour tout le fichier ; à la première erreur, rollback
    complet et aucune écriture métier. Le rapport conserve les erreurs.
  - `mode=partial` : les lignes valides sont appliquées par lots ; les lignes invalides sont
    ignorées et listées dans le rapport.

### Idempotence et upsert

L'import est idempotent sur `registrationNumber` :

- matricule absent : création de l'étudiant et de son inscription annuelle ;
- matricule présent : mise à jour de l'identité et upsert de l'inscription
  `(studentId, academicYearId)`.

Rejouer le même fichier ne crée donc aucun doublon. `registrationNumber` et
`institutionalEmail` restent uniques ; un e-mail déjà utilisé par un autre matricule est une
erreur de ligne, pas une mise à jour silencieuse.

### Rapport d'erreurs

Le rapport a la forme :

```json
{
  "data": {
    "id": "imp-0001",
    "dryRun": true,
    "totalRows": 10,
    "createdRows": 8,
    "updatedRows": 1,
    "skippedRows": 1,
    "errorCount": 2,
    "errors": [
      { "line": 4, "column": "cohortId", "code": "COHORT_NOT_FOUND", "message": "..." }
    ]
  }
}
```

- `line` est le numéro de ligne du fichier source (l'en-tête est la ligne 1) ;
- `column` est le nom de colonne CSV concerné (ou un chemin de ligne) ;
- `code` est un code stable documenté dans `docs/import-etudiants.md` ;
- `errorCount` compte les erreurs, `skippedRows` les lignes distinctes en erreur.

Les erreurs de fichier (vide, en-têtes manquants, taille, structure CSV illisible) sont renvoyées
en `422 VALIDATION_FAILED` au format commun `detail.fields[]`, sans job métier. Les erreurs de
ligne (valeurs, références, doublons, nombre de colonnes d'une ligne) donnent une réponse `200` avec
le rapport.

### Rôles et audit

- Seule `administration` peut importer et relire un rapport ; les autres rôles reçoivent
  `403 AUTH_FORBIDDEN`, un appel sans jeton `401`.
- Chaque tentative de dry-run ou d'application enregistre un `ImportJob` : identifiant
  `imp-NNNN`, fichier, mode, statut, compteurs, erreurs JSONB, demandeur (`requestedBy`),
  dates de début et de fin. Le job est conservé pour audit.
- Aucune donnée réelle : les fichiers de démonstration et de test sont fictifs.

### Contrat

Le lot 1 reste **seul éditeur** du contrat. P2 fournit un fragment OpenAPI
(`platform/core-data/docs/openapi-import.fragment.yaml`) décrivant les deux opérations, les
schémas de rapport et les erreurs. Le lot 1 l'intègre dans `contracts/source/` et régénère le
contrat publié ; P2 ne modifie ni la source ni les fichiers générés.

## Conséquences

- Une migration additive crée la table `core_data.import_jobs` et la séquence `imp-NNNN` ;
  aucune table existante n'est modifiée.
- Une migration additive ajoute les index de performance (`students(entry_year)`,
  `enrollments(academic_year_id, status)`, `teachers(active)`, `rooms(active)`,
  `import_jobs(created_at)`).
- Le service passe en version 0.5.0 ; le contrat reste v1.0.0 tant que le fragment n'est pas
  intégré par le lot 1.
- Le parseur CSV est écrit sans dépendance npm, conformément à la règle P3.
- La scolarité dispose d'un format simple et documenté ; toute colonne supplémentaire passe par
  le PO et une évolution du contrat.
- L'ADR reste `Proposé` jusqu'à la revue de sprint et à la validation du comité d'architecture.
