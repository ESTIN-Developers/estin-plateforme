# Serveurs de maquettes du référentiel

Deux maquettes répondent selon le contrat [referentiel.openapi.yaml](../contracts/referentiel.openapi.yaml).
Seul prérequis : **Node.js 24** (aucune dépendance à installer pour les maquettes).

| Maquette | Commande (depuis la racine du dépôt) | Port | Pour quoi |
|---|---|---|---|
| **Prism** (pilotée par le contrat) | `npx --yes @stoplight/prism-cli@5.15.10 mock platform/core-data/contracts/referentiel.openapi.yaml` | 4010 | Réponses d'exemple du contrat, validation stricte des requêtes |
| **Données** (jeu de données fictives) | `node platform/core-data/mock/server.mjs` | 4011 | Vraies listes : filtres, pagination, tri, 404, règles de rôles |

Les deux exigent un en-tête `Authorization: Bearer <jeton>` (sinon `401 AUTH_TOKEN_MISSING`).
La signature du jeton n'est pas vérifiée : ce sont des maquettes.

> Raccourcis : `pnpm --filter @estin/core-data-contracts mock` (Prism) et
> `pnpm --filter @estin/core-data-contracts mock:data` (données).
> Le Docker Compose de P3 (`platform/shell/infra`, profil `referentiel`) lance aussi Prism sur le port 4010.

### Avec Docker (sans Node)

```bash
docker run --rm -p 4010:4010 -v "$PWD/platform/core-data/contracts:/contrats:ro" stoplight/prism:5.15.10 mock -h 0.0.0.0 /contrats/referentiel.openapi.yaml
```

## Exemples de requêtes

Toutes les URL commencent par `http://localhost:4011/api/v1/core-data` (ou `:4010` pour Prism).

```bash
# Étudiants de 3CS en IA (stages, PFE)
curl -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/students?level=3CS&departmentId=dep-0002"

# Étudiants d'un groupe de TD (emploi du temps), 100 par page
curl -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/students?groupId=grp-2026-1cp-g1&pageSize=100"

# Résoudre en un appel les étudiants référencés par un module
curl -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/students?ids=etu-0083,etu-0084"

# Diplômés de l'année dernière (scolarité)
curl -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/students?status=graduated&academicYearId=au-2025-2026"

# Encadrants permanents en cybersécurité, recherche par domaine
curl -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/teachers?departmentId=dep-0003&employmentStatus=permanent"
curl -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/teachers?q=cryptographie"

# Promotions de l'année en cours, puis une promotion avec ses groupes
curl -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/cohorts"
curl -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/cohorts/pro-2026-3cs-ia"

# Salles de TP d'au moins 20 places ; salles de soutenance avec visioconférence
curl -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/rooms?type=computer_lab&minCapacity=20"
curl -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/rooms?equipment=projector,video_conference"

# Année universitaire en cours, départements
curl -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/academic-years?status=current"
curl -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/departments"
```

Erreurs, toujours au [format commun de P3](../../shell/errors/README.md) `{ code, message, detail }` :

```bash
curl -i "http://localhost:4011/api/v1/core-data/students"                                             # 401 AUTH_TOKEN_MISSING
curl -i -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/students/etu-9999"     # 404 RESOURCE_NOT_FOUND
curl -i -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/students?pageSize=500" # 422 VALIDATION_FAILED
```

Avec Prism, l'en-tête `Prefer` choisit la réponse : `-H "Prefer: code=404"`.

### Côté code (TypeScript)

Les types sont publiés par le paquet `@estin/core-data-contracts` (ajouter
`"@estin/core-data-contracts": "workspace:*"` aux dépendances du module) :

```ts
import { CORE_DATA_API_PREFIX, type StudentPage } from '@estin/core-data-contracts';

const base = process.env.CORE_DATA_URL ?? `http://localhost:4011${CORE_DATA_API_PREFIX}`;
const res = await fetch(`${base}/students?level=3CS&departmentId=dep-0002`, {
  headers: { Authorization: `Bearer ${token}` },
});
const body = await res.json();
if (!res.ok) throw new Error(body.message); // { code, message, detail }
const { data, pagination } = body as StudentPage;
```

Les types `paths` et `operations` (générés par `openapi-typescript`) conviennent aussi à un client
typé comme `openapi-fetch`.

## Essayer les règles de rôles (maquette « données » uniquement)

Avec un jeton opaque (`Bearer dev`), tout est permis. Avec un JWT, la maquette lit les claims de P1
([format-jwt.md](../../identity/docs/format-jwt.md)) : `person_id`, `roles`, `department_id`, `exp`,
et applique les règles du contrat (rôles par opération, portée « soi » de l'étudiant, champs
restreints). Un JWT sans `roles` n'a accès à rien ; un JWT expiré donne `401 AUTH_TOKEN_EXPIRED`.

`mock/token.mjs` fabrique un JWT **non signé** avec ces claims, à partir du jeu de données
(rôles et département déduits de la fiche) :

```bash
TOKEN=$(node platform/core-data/mock/token.mjs etu-0083)   # student, dep-0002
curl -H "Authorization: Bearer $TOKEN" "http://localhost:4011/api/v1/core-data/students/etu-0083"  # 200, sa fiche complète
curl -H "Authorization: Bearer $TOKEN" "http://localhost:4011/api/v1/core-data/students/etu-0084"  # 403 AUTH_FORBIDDEN
curl -H "Authorization: Bearer $TOKEN" "http://localhost:4011/api/v1/core-data/students"           # 403 AUTH_FORBIDDEN

TOKEN=$(node platform/core-data/mock/token.mjs ens-0010)   # teacher, dep-0002
curl -H "Authorization: Bearer $TOKEN" "http://localhost:4011/api/v1/core-data/students/etu-0084"  # 200, sans date ni lieu de naissance

TOKEN=$(node platform/core-data/mock/token.mjs adm-0001)   # administration : tous les champs
TOKEN=$(node platform/core-data/mock/token.mjs tst-0001)   # aucun rôle : 403 partout
TOKEN=$(node platform/core-data/mock/token.mjs ens-0010 teacher department-head)   # rôles imposés
```

Avec Keycloak lancé (Docker Compose de P3), un vrai jeton de P1 fonctionne aussi : voir
[comptes-de-test.md](../../identity/docs/comptes-de-test.md).

## Vérifier la conformité au contrat

```bash
node platform/core-data/mock/server.mjs &
npx --yes @stoplight/prism-cli@5.15.10 proxy platform/core-data/contracts/referentiel.openapi.yaml http://localhost:4011 --port 4012 --errors &
node platform/core-data/scripts/check-contract.mjs   # toutes les requêtes conformes
```

Le proxy Prism valide chaque requête et chaque réponse ; le script lit aussi chacune des fiches du
jeu de données. Les tests du paquet (`pnpm --filter @estin/core-data-contracts test`) font la même
validation sans Prism (schémas du contrat via ajv) et tournent en CI.
