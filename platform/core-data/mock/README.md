# Serveurs de maquettes du référentiel

Deux maquettes répondent selon le contrat [referentiel.openapi.yaml](../contracts/referentiel.openapi.yaml).
Seul prérequis : **Node.js 20 ou plus** (rien à installer dans le dépôt).

| Maquette | Commande (depuis la racine du dépôt) | Port | Pour quoi |
|---|---|---|---|
| **Prism** (pilotée par le contrat) | `npx --yes @stoplight/prism-cli@5 mock platform/core-data/contracts/referentiel.openapi.yaml` | 4010 | Réponses d'exemple du contrat, validation stricte des requêtes |
| **Données** (jeu de données fictives) | `node platform/core-data/mock/server.mjs` | 4011 | Vraies listes : filtres, pagination, tri, 404, règles de rôles |

Les deux exigent un en-tête `Authorization: Bearer <jeton>` (sinon `401`). Le jeton n'est pas vérifié.

> Depuis `platform/core-data/`, les mêmes commandes existent en raccourcis : `npm run mock`,
> `npm run mock:data`.

### Avec Docker (sans Node)

```bash
docker run --rm -p 4010:4010 -v "$PWD/platform/core-data/contracts:/contrats:ro" stoplight/prism:5 mock -h 0.0.0.0 /contrats/referentiel.openapi.yaml
```

## Exemples de requêtes

Toutes les URL commencent par `http://localhost:4011/api/v1/core-data` (ou `:4010` pour Prism).

```bash
# Étudiants de 3CS en IA (stages, PFE)
curl -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/students?level=3CS&departmentId=dep-ia"

# Étudiants d'un groupe de TD (emploi du temps), 100 par page
curl -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/students?groupId=grp-2026-1cp-g1&pageSize=100"

# Résoudre en un appel les étudiants référencés par un module
curl -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/students?ids=etu-0083,etu-0084"

# Diplômés de l'année dernière (scolarité)
curl -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/students?status=graduated&academicYearId=au-2025-2026"

# Encadrants permanents en cybersécurité, recherche par domaine
curl -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/teachers?departmentId=dep-cyb&employmentStatus=permanent"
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

Erreurs, toujours au format `{ code, message, detail }` :

```bash
curl -i "http://localhost:4011/api/v1/core-data/students"                                           # 401 UNAUTHENTICATED
curl -i -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/students/etu-9999"   # 404 NOT_FOUND
curl -i -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/students?pageSize=500" # 400 VALIDATION_ERROR
```

Avec Prism, l'en-tête `Prefer` choisit la réponse : `-H "Prefer: code=404"`.

### Côté code (TypeScript)

```ts
const base = process.env.CORE_DATA_URL ?? 'http://localhost:4011/api/v1/core-data';
const res = await fetch(`${base}/students?level=3CS&departmentId=dep-ia`, {
  headers: { Authorization: `Bearer ${token}` },
});
if (!res.ok) throw new Error((await res.json()).message);
const { data, pagination } = await res.json();
```

Types TypeScript générés depuis le contrat :
`npx openapi-typescript platform/core-data/contracts/referentiel.openapi.yaml -o <votre-module>/src/core-data.d.ts`.

## Essayer les règles de rôles (maquette « données » uniquement)

Avec un jeton quelconque (`Bearer dev`), tout est permis. Avec un JWT qui porte des rôles, la
maquette applique les règles proposées dans le contrat. `mock/token.mjs` fabrique un JWT **non
signé**, valable seulement pour la maquette :

```bash
TOKEN=$(node platform/core-data/mock/token.mjs student etu-0083)
curl -H "Authorization: Bearer $TOKEN" "http://localhost:4011/api/v1/core-data/students/etu-0083"  # 200, sa fiche complète
curl -H "Authorization: Bearer $TOKEN" "http://localhost:4011/api/v1/core-data/students/etu-0084"  # 403
curl -H "Authorization: Bearer $TOKEN" "http://localhost:4011/api/v1/core-data/students"           # 403

TOKEN=$(node platform/core-data/mock/token.mjs teacher ens-0010)
curl -H "Authorization: Bearer $TOKEN" "http://localhost:4011/api/v1/core-data/students/etu-0084"  # 200, sans date ni lieu de naissance
```

Rôles reconnus : `student`, `teacher`, `administration`, `department_head` (lus dans `roles` ou
`realm_access.roles` ; personne dans `personId` ou `sub`). Ils seront alignés sur le format de P1.

## Vérifier la conformité au contrat

```bash
node platform/core-data/mock/server.mjs &
npx --yes @stoplight/prism-cli@5 proxy platform/core-data/contracts/referentiel.openapi.yaml http://localhost:4011 --port 4012 --errors &
node platform/core-data/scripts/check-contract.mjs   # 189/189 requêtes conformes
```

Le proxy Prism valide chaque requête et chaque réponse ; le script lit aussi chacune des fiches du
jeu de données, ce qui valide toutes les données contre les schémas du contrat.
