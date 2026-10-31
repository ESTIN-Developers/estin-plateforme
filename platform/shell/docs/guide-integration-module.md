# Guide d'intégration d'un module

- **Propriétaire** : P3 — Coque et DevOps
- **Statut** : Brouillon publié (Sprint 0)
- **Pour** : les équipes métier (stages, PFE, scolarité, emploi du temps…)
- **Objectif** : le jour même, votre module s'affiche dans la coque, répond sur `/api/v1/<module>`
  et passe la CI.

Exemple complet à lire à côté de ce guide : [`modules/hello/`](../../../modules/hello/).

---

## Étape 0 — Préparer son poste (une fois)

| Outil | Version | Vérifier |
|---|---|---|
| Node.js | 24.15 (LTS), voir [`.nvmrc`](../../../.nvmrc) | `node -v` |
| pnpm | 12.16.1, fourni par Corepack | `corepack enable` puis `pnpm -v` |
| Docker | Docker Desktop ou Docker Engine + Compose | `docker compose version` |
| Git | récent | `git --version` |

```bash
git clone <url-du-dépôt> estin && cd estin
corepack enable
pnpm install
pnpm verifier          # lint + tests + build de tout l'espace de travail
```

> Windows : si `corepack enable` échoue faute de droits, utiliser `corepack pnpm <commande>`
> partout à la place de `pnpm <commande>`.

## Étape 1 — Créer son module depuis le gabarit

Choisir l'identifiant du module : **kebab-case, sans accent**, identique au nom du dossier, au
préfixe d'API et à l'adresse dans la coque (ex. `stages`, `emploi-du-temps`). Les préfixes
`identity`, `core-data`, `shell` et `connexion` sont réservés.

```bash
git switch -c feat/stages-initialisation
pnpm module:creer stages "Stages"
pnpm install
```

Le générateur :

| Crée | Rôle |
|---|---|
| `modules/stages/contracts/openapi.yaml` | contrat de votre API (à compléter **avant** le code) |
| `modules/stages/backend/` | paquet `@estin/stages-backend` : module NestJS, service, contrôleur, tests |
| `modules/stages/frontend/` | paquet `@estin/stages-frontend` : manifeste et page d'accueil |
| `modules/stages/README.md` | fiche du module, matrice routes / rôles |

| Modifie (branchement dans la coque) | Ligne ajoutée |
|---|---|
| `platform/shell/api/src/modules.ts` et `package.json` | `StagesModule` servi sous `/api/v1/stages` |
| `platform/shell/web/src/modules.ts` et `package.json` | `stagesModule` affiché sous `/stages` et dans le menu |

Ces deux fichiers appartiennent à P3 : c'est voulu, votre PR de création sera relue par P3.

Ajoutez à la main votre ligne dans [`.github/CODEOWNERS`](../../../.github/CODEOWNERS) :

```text
/modules/stages/    @estin-plateforme/stages
```

## Étape 2 — Lancer la plateforme en local

```bash
# Services : PostgreSQL, Keycloak (realm de P1), Caddy ; + mock du référentiel P2
docker compose -f platform/shell/infra/docker-compose.yml --profile referentiel up -d

# Applications : coque Next.js (port 3000) et API NestJS hôte (port 3333)
pnpm dev
```

| Adresse | Quoi |
|---|---|
| http://localhost:3000/stages | votre page dans la coque |
| http://localhost:3000/api/v1/stages/health | votre API, relayée par la coque |
| http://localhost:3333/api/v1/stages/health | votre API, directement |
| http://localhost:8000 | tout derrière Caddy (comme sur staging) |
| http://localhost:8080 | Keycloak (console : `admin` / `admin`) |
| http://localhost:4010/api/v1/core-data/students | mock du référentiel (P2) |

`pnpm dev` compile d'abord les paquets dont dépend l'API ; après une modification du backend
d'un module, relancez `pnpm dev` (la coque Next.js, elle, se recharge seule).

Détails : [`platform/shell/infra/README.md`](../infra/README.md).

## Étape 3 — Écrire le contrat, puis le backend

1. **Contrat d'abord** : décrire chaque route dans `contracts/openapi.yaml`, avec ses rôles
   (`x-roles`) et ses erreurs (`$ref` vers le [schéma d'erreur commun](../errors/README.md)).
   Nommage des routes : [règles de P1](../../identity/docs/routes-passerelle.md)
   (`/api/v1/<module>/<ressource-au-pluriel>/<id>`).
2. **Contrôleur** : `@Controller('stages')` — le préfixe `/api/v1` est ajouté par la coque.
3. **Fermé par défaut** : chaque route porte `@Roles(...)`. Une route sans annotation est refusée.
   `@Public()` est réservé à la sonde `health` ; toute PR qui l'ajoute ailleurs est relue par P1.

   ```ts
   import { Roles } from '@estin/shell-nest';

   @Roles('teacher', 'department-head')
   @Get('offers')
   list() { … }
   ```

4. **Erreurs** : lever une `ApiException`, jamais renvoyer un objet d'erreur à la main.

   ```ts
   import { ErrorCode, moduleErrorCode } from '@estin/shell-errors';
   import { ApiException } from '@estin/shell-nest';

   throw ApiException.fromCatalogue(ErrorCode.RESOURCE_NOT_FOUND, { id });
   throw new ApiException(422, moduleErrorCode('stages', 'OFFER_EXPIRED'), "Cette offre est close.");
   ```

   Toute autre exception devient une erreur 500 `INTERNAL_ERROR` qui ne révèle rien au client.
5. **Tests** (obligatoires, vérifiés en revue) :
   - unitaires sur le service (`*.service.spec.ts`, Vitest) ;
   - **au moins un test d'intégration par endpoint** (`*.controller.spec.ts`, Supertest), avec
     `createModuleTestApp(StagesModule)` qui démarre votre module exactement comme l'application hôte.

```bash
pnpm nx run-many -t lint test build -p @estin/stages-backend
```

## Étape 4 — Écrire les pages

- Déclarer chaque page dans le manifeste (`frontend/src/index.ts`) :

  ```ts
  export const stagesModule = defineModule({
    id: 'stages',
    label: 'Stages',
    pages: [
      { path: '', title: 'Stages', component: HomePage },
      { path: 'offres/:id', title: "Offre de stage", component: OfferPage }, // params.id
    ],
  });
  ```

- Construire l'interface **uniquement** avec le [design system](../ui/README.md) (`Button`,
  `TextField`, `DataTable`, `PageHeader`, `Alert`), libellés en français. Pas de CSS global.
- Appeler l'API avec `apiGet` / `apiSend` de `@estin/shell-ui` : chemins relatifs `/api/v1/…`,
  erreurs reçues sous forme d'`ApiClientError` (`code`, `message`, `detail`). Le jeton d'accès sera
  ajouté par ce client quand la connexion sera branchée dans la coque : vous n'avez rien à prévoir.
- Une page qui utilise `useState`/`useEffect` commence par `'use client';`.

## Étape 5 — S'authentifier sur le faux serveur (Keycloak de P1)

Le realm `estin` de P1 est importé au démarrage de Keycloak. Comptes de test : voir
[comptes-de-test.md](../../identity/docs/comptes-de-test.md) (mot de passe `estin-dev`, ex.
`etu-0001`, `ens-0001`, `ens-0003` chef de département, `adm-0001`, `tst-0001` sans rôle).

```bash
TOKEN=$(curl -s -X POST http://localhost:8080/realms/estin/protocol/openid-connect/token \
  -d grant_type=password -d client_id=estin-dev-cli \
  -d username=ens-0001 -d password=estin-dev | node -pe "JSON.parse(require('fs').readFileSync(0)).access_token")

curl -i http://localhost:3333/api/v1/stages -H "Authorization: Bearer $TOKEN"
```

> **État au Sprint 0** : la vérification des jetons (`@estin/identity-auth`, P1) n'est pas encore
> branchée dans l'application hôte. D'ici là, le guard provisoire de la coque est **fermé** : les
> routes `@Roles(...)` répondent `401 AUTH_TOKEN_INVALID` même avec un jeton valide. Écrivez vos
> routes et vos tests normalement ; elles s'ouvriront sans changement de votre part quand P1 livrera
> (seul le chemin d'import de `Roles` / `Public` changera, voir les
> [notes de version](notes-de-version.md)). Format du jeton (`person_id`, `roles`,
> `department_id`) : [format-jwt.md](../../identity/docs/format-jwt.md).

## Étape 6 — Lire le référentiel (mock de P2)

Étudiants, enseignants, promotions, salles et départements **ne se recopient pas** : on les lit
via l'API du noyau et on ne stocke que leurs identifiants (`etu-0001`, `ens-0001`…).

```bash
docker compose -f platform/shell/infra/docker-compose.yml --profile referentiel up -d core-data-mock
curl "http://localhost:4010/api/v1/core-data/students?pageSize=2"
```

- **Depuis une page** : `apiGet('/api/v1/core-data/students?pageSize=20')` — la coque (et Caddy)
  relaient `/api/v1/core-data/*` vers le mock.
- **Depuis le backend** : `fetch(`${process.env.CORE_DATA_URL ?? 'http://localhost:4010'}/api/v1/core-data/students/${id}`)`.
  Les types TypeScript générés du contrat seront fournis par P2 (`@estin/core-data-contracts`).

Contrat : `platform/core-data/contracts/referentiel.openapi.yaml` (P2). Le mock Prism répond selon
les exemples du contrat ; P2 fournit aussi un jeu de données fictives.

## Étape 7 — Ouvrir sa PR

1. Commits au format Conventional Commits, préfixés par le module :
   `feat(stages): ajouter la liste des offres`.
2. Avant de pousser :

   ```bash
   pnpm format
   pnpm verifier
   ```

3. Ouvrir la PR vers `main` et remplir le modèle (Definition of Done).
4. La CI exécute, pour les projets touchés : format, lint (**frontières entre modules incluses**,
   voir [frontieres-nx.md](frontieres-nx.md)), tests, build. Elle doit être verte.
5. Relecture : 1 approbation pour `modules/<module>/` ; la PR de création touche aussi
   `platform/shell/` (branchement) → une approbation de P3 en plus.

## En cas de blocage

Ticket `platform-request` (modèle dans GitHub) : P3 fournit un contournement sous 48 h.
Permanence hebdomadaire de P3 : voir le Scrum of Scrums.
