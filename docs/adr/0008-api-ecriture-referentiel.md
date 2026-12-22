# ADR-0008 — API d'écriture du référentiel

- **Statut** : Proposé
- **Date** : 2026-12-14
- **Proposé par** : P2 — Noyau de données
- **Équipes impactées** : P1 (rôles et jetons), P3 (API hôte, Docker Compose, CI), équipes métier
  consommatrices du référentiel (scolarité, stages, PFE, emploi du temps), lots 2 et 3 du Sprint 2
  (import CSV, notifications et fichiers)

## Contexte

Le service `@estin/core-data-api` (ADR-0007, contrat v0.2.0) sait lire le référentiel, mais aucune
équipe ne peut créer ni modifier une fiche. La scolarité ne peut pas inscrire un étudiant, et
l'import CSV prévu par le lot 2 du Sprint 2 n'a pas d'opération d'écriture sur laquelle s'appuyer.

Le référentiel reste l'**unique source de vérité** : les modules métier ne lisent ni n'écrivent
jamais les tables `core_data`. Toute création ou modification passe par l'API, sous contrat
OpenAPI. Le contrat v0.2.0 est un brouillon publié : ses 12 opérations de lecture ne doivent pas
changer ; les nouvelles opérations forment une évolution **additive** publiée en **v1.0.0**.

Les règles déjà actées s'appliquent : NestJS 12 en ESM (ADR-0002), identifiants opaques fournis par
le noyau (ADR-0004), authentification et rôles de P1 (`@estin/identity-auth`), erreurs au format
commun de P3, données fictives uniquement (loi 18-07), aucune dépendance npm supplémentaire,
aucune modification des fichiers racine gérés par P3.

## Options envisagées

1. **Écriture directe par les modules dans PostgreSQL** — rapide à court terme, mais contourne le
   contrat, duplique les règles de validation et casse l'unicité de la source de vérité.
2. **Opérations d'écriture dans le même contrat, sous `/api/v1/core-data`** — additif, sans
   rupture pour les lecteurs existants : les 12 opérations de lecture et leurs réponses restent
   identiques, les six opérations `POST`/`PATCH` s'ajoutent avec les mêmes identifiants, les mêmes
   codes d'erreur et les mêmes conventions.
3. **Nouveau préfixe `/v2` pour l'écriture** — isole davantage, mais impose deux bases de chemins
   et deux jeux de types pour un référentiel qui reste unique ; réservé aux évolutions cassantes.

## Décision

Option 2. Le contrat passe en **v1.0.0** (additif) et le service expose six opérations d'écriture,
toutes réservées au rôle `administration` (`x-estin-roles: [administration]` dans le contrat,
`@Roles('administration')` dans le service) :

| Méthode | Chemin | Réponse | Effet |
|---|---|---|---|
| `POST` | `/students` | `201` + `Location` + fiche `Student` | crée l'étudiant et son inscription annuelle |
| `PATCH` | `/students/{studentId}` | `200` + fiche `Student` | modification partielle ; `enrollment` crée ou met à jour l'inscription de l'année indiquée |
| `POST` | `/teachers` | `201` + `Location` + fiche `Teacher` | crée un enseignant |
| `PATCH` | `/teachers/{teacherId}` | `200` + fiche `Teacher` | modification partielle |
| `POST` | `/rooms` | `201` + `Location` + fiche `Room` | crée une salle |
| `PATCH` | `/rooms/{roomId}` | `200` + fiche `Room` | modification partielle ; l'identifiant `sal-…` reste stable même si le code change |

Les opérations de lecture existantes ne changent pas. Les rôles `student`, `teacher` et
`department-head` reçoivent `403 AUTH_FORBIDDEN` sur toute écriture ; un appel sans jeton reçoit
`401`.

### Règles d'écriture

- **Pas de suppression physique.** Une fiche se désactive : `active: false` pour un enseignant ou
  une salle, `status` d'inscription (`suspended`, `withdrawn`, `graduated`) pour un étudiant. Les
  modules qui conservent un identifiant ne perdent jamais la référence.
- **Création d'un étudiant = une transaction.** L'identité (`Student`) et l'inscription annuelle
  (`Enrollment`) sont créées dans la même transaction PostgreSQL : les deux existent ou aucune des
  deux. Si l'insertion de l'inscription échoue, l'étudiant est annulé.
- **Inscription annuelle.** `PATCH /students/{studentId}` avec `enrollment` met à jour l'inscription
  de l'année indiquée ou la crée si elle n'existe pas (clé `(studentId, academicYearId)`). La fiche
  lue projette l'inscription la plus récente, comme en lecture (ADR-0007).
- **Cohérence de l'inscription.** L'année universitaire, la promotion et le groupe doivent exister ;
  le groupe doit appartenir à la promotion et la promotion à l'année. Toutes les incohérences sont
  signalées en une seule réponse `422`.
- **Génération des identifiants.**
  - `etu-NNNN` et `ens-NNNN` proviennent de séquences PostgreSQL (`core_data.student_id_seq`,
    `core_data.teacher_id_seq`), créées par la migration additive
    `20261214090000_id_sequences`. `nextval()` garantit qu'aucune valeur n'est attribuée deux fois,
    même sous créations concurrentes. Une séquence n'étant pas transactionnelle, un échec de
    transaction peut laisser un **trou** dans la numérotation : c'est accepté, un numéro n'est
    jamais réattribué.
  - Une salle reçoit à la création `sal-` + le code normalisé (`C101` → `sal-c101`, `ZZ-101` →
    `sal-zz-101`). Le code est unique ; l'identifiant reste stable ensuite même si le code est
    modifié.
  - Le *seed* replace les séquences au-dessus du jeu de données (prochaine valeur `etu-0107`,
    `ens-0025`) après chaque rechargement.
- **Doublons.** `registrationNumber` et `institutionalEmail` (étudiants), `staffNumber` et
  `institutionalEmail` (enseignants), `code` (salles) sont uniques. Le service effectue une
  vérification préalable pour un message clair, puis la contrainte unique PostgreSQL tranche en
  dernier en cas de course entre deux requêtes ; les deux chemins renvoient
  `409 RESOURCE_CONFLICT` avec `detail: { resource, field, value }`.
- **Validation.** `422 VALIDATION_FAILED` avec `detail.fields[]` (`{ path, rule, message }`), toutes
  les erreurs de champ étant accumulées en une réponse. Les champs inconnus sont refusés
  (`NOT_ALLOWED`), les corps `PATCH` vides aussi (`path: "body"`, `REQUIRED`). Contrôles croisés :
  `entryYear` correspond aux 4 premiers chiffres du matricule (`AAAA-NNNN` pour un étudiant,
  `ENS-NNNN` pour un enseignant) ; `birthDate` réelle, entre 1900 et aujourd'hui ;
  `0 <= examCapacity <= capacity` (capacité et capacité d'examen), y compris en `PATCH` avec les
  valeurs existantes ; `domains` et `equipment` sans doublon ; appartenance groupe → promotion →
  année.
- **Champs sensibles.** La réponse d'écriture suit la même projection que la lecture : `birthDate`
  et `birthPlace` ne sont présents que pour `administration` (ou l'étudiant lui-même en lecture).
- **Erreurs.** `401` (`AUTH_TOKEN_*`), `403` (`AUTH_FORBIDDEN`), `404` (`RESOURCE_NOT_FOUND`, avec
  `detail.id`), `409` (`RESOURCE_CONFLICT`), `422` (`VALIDATION_FAILED`), `500` (`INTERNAL_ERROR`),
  toutes au format P3 `{ code, message, detail }`.

## Conséquences

- Le contrat publié `platform/core-data/contracts/referentiel.openapi.yaml` et les types
  `@estin/core-data-contracts` sont régénérés en **v1.0.0** ; le paquet passe en version `1.0.0`,
  le service en `0.4.0`. Les nouveaux schémas exportés sont `EnrollmentInput`, `StudentCreate`,
  `StudentUpdate`, `TeacherCreate`, `TeacherUpdate`, `RoomCreate`, `RoomUpdate`.
- Aucune nouvelle dépendance npm, aucune modification des fichiers racine. Une seule migration
  additive est ajoutée (`id_sequences`).
- Le lot 2 (import CSV) réutilise les schémas de validation, la transaction étudiant + inscription
  et les mêmes réponses d'erreur ; il n'écrit pas directement en base. Le lot 3 (notifications,
  fichiers) pourra déclencher une notification après une création réussie sans changer ces
  opérations.
- P1 n'a rien à modifier : les écritures s'appuient sur les rôles déjà portés par le jeton
  (`administration`). Un éventuel affinage en permissions (`core-data:students:write`…) suppose
  une évolution du format de jeton, hors de cet ADR.
- P3 n'a pas de travail de branchement supplémentaire : les mêmes routes passent par l'API hôte.
  Les tests d'intégration supposent toujours `db:setup` avant la suite ; les tests d'écriture
  nettoient leurs propres données.
- La limitation « lecture seule » de l'ADR-0007 et des notes 0.3.0 est levée pour ces trois
  ressources ; les autres ressources (départements, années, promotions) restent en lecture.
- L'ADR reste `Proposé` jusqu'à la revue de sprint et à la validation du comité d'architecture.
