# Notes de version — Noyau de données (P2)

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
