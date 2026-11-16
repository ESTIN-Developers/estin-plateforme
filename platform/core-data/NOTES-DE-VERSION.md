# Notes de version — Noyau de données (P2)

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
