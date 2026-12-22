# Intégration du référentiel dans l'application hôte (P3)

- **Demande** : issue #32 (« Enregistrer le service du référentiel dans l'API hôte et le Docker Compose »),
  ligne P2 → P3 de `docs/coordination/interfaces.md`.
- **Responsable de l'intégration** : P3 (`platform/shell/`). P2 ne modifie jamais `platform/shell/` :
  P2 fournit ici le module, l'image et les blocs à reprendre, P3 les fusionne.
- **Statut** : côté P2 livré (sur `feature/sprint3-p2-integration-p3`), intégration P3 en attente.

## 1. Module à enregistrer dans l'API hôte

`@estin/core-data-api` exporte `CoreDataModule` (`platform/core-data/api/src/core-data.module.ts`).
C'est le même ensemble de ressources que `AppModule`, sans options, avec la route de santé
`GET /health`. La liste des modules métier de l'hôte accepte des classes :

```ts
// platform/shell/api/src/modules.ts (à reprendre par P3)
import { CoreDataModule } from '@estin/core-data-api';

export const BUSINESS_MODULES: Type<unknown>[] = [
  HelloModule,
  CoreDataModule,
  // estin:module-list - ...
];
```

Prérequis pour P3 :
- ajouter `"@estin/core-data-api": "workspace:*"` aux dépendances de `platform/shell/api/package.json`,
  puis `pnpm install` (le verrou `pnpm-lock.yaml` est tenu par P3) ;
- le paquet doit être compilé (`pnpm --filter @estin/core-data-api build`) avant l'hôte.

### Préfixe de route

Les contrôleurs du service sont déclarés sans préfixe (`@Controller('students')`) ; le service
expose ses routes sous `/api/v1/core-data` grâce à `setGlobalPrefix` dans `main.ts`. Dans l'hôte, le
préfixe commun est `api/v1` : P3 doit monter `CoreDataModule` sous `core-data`, par exemple avec
`RouterModule.register([{ path: 'core-data', module: CoreDataModule }])`, pour obtenir
`/api/v1/core-data/…` exactement comme le contrat. À confirmer par P3 avant fusion.

## 2. Image Docker du service

`platform/core-data/api/Dockerfile` (contexte de build : racine du dépôt, `.dockerignore` à côté) :
Node 24, `pnpm install --frozen-lockfile`, génération Prisma, compilation des dépendances, puis
`node dist/main.js` sur le port 3333.

**État : non vérifiée.** Le moteur Docker n'était pas démarré sur le poste de P2 au moment de la
rédaction (`docker build` a échoué à la connexion au moteur). À vérifier avant fusion :

```powershell
docker build -f platform/core-data/api/Dockerfile -t estin-core-data:test .
```

## 3. Bloc à ajouter au Docker Compose (P3)

À insérer dans `platform/shell/infra/docker-compose.yml`, à la place du mock `core-data-mock`
(profil `referentiel`) :

```yaml
  core-data:
    build:
      context: ../..
      dockerfile: platform/core-data/api/Dockerfile
    profiles: ['referentiel']
    environment:
      PORT: 3333
      DATABASE_URL: postgresql://${POSTGRES_USER:-estin}:${POSTGRES_PASSWORD:-estin-dev}@postgres:5432/${POSTGRES_DB:-estin}?schema=core_data
      IDENTITY_ISSUER_URL: ${IDENTITY_ISSUER_URL:-http://localhost:8080/realms/estin}
    ports:
      - '${CORE_DATA_PORT:-3333}:3333'
    depends_on:
      postgres:
        condition: service_healthy
    healthcheck:
      test: ['CMD', 'node', '-e', "fetch('http://localhost:3333/api/v1/core-data/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
      interval: 5s
      timeout: 3s
      retries: 10
```

Dans `caddy` : remplacer la valeur par défaut `CORE_DATA_UPSTREAM` (`core-data-mock:4010`) par
`core-data:3333` une fois le service en place, et retirer le mock si plus personne ne le consomme.

Points à confirmer par P3 :
- `IDENTITY_ISSUER_URL` : l'émetteur des jetons doit être `http://localhost:8080/realms/estin`
  (valeur fixe de P1). Dans un conteneur, la validation des jetons doit encore pouvoir joindre
  Keycloak ; à vérifier en local.
- Le service utilise le guard `@estin/identity-auth` : si l'hôte enregistre déjà son propre guard,
  les deux ne doivent pas se contredire.

## 4. Variables d'environnement

| Variable | Obligatoire | Rôle |
|---|---|---|
| `DATABASE_URL` | oui | PostgreSQL du schéma `core_data` (`postgresql://…`). |
| `PORT` | non | Port HTTP, `3333` par défaut. |
| `IDENTITY_ISSUER_URL` | oui en recette | Émetteur des jetons de P1. |

## 5. Vérification de recette (P3 avec P2)

1. `GET /api/v1/core-data/health` renvoie `200 { status: 'ok', version }` sans jeton.
2. Un jeton `adm-0001` (administration) lit `GET /api/v1/core-data/students` : `200`, liste paginée.
3. Un jeton `etu-0083` (étudiant) reçoit `403 AUTH_FORBIDDEN` sur la même route.
4. `POST /api/v1/core-data/students` avec un jeton administration crée un étudiant (`201 + Location`).
5. `POST /api/v1/core-data/imports/students?dryRun=true` avec un CSV valide renvoie `200` et ne crée rien.

## 6. Hors périmètre de cette livraison

- Les endpoints `notifications` et `files` ne sont pas implémentés : ne pas les exposer dans l'hôte
  tant que leur implémentation n'est pas fusionnée.
- La mise à jour de `platform/shell/` et de `pnpm-lock.yaml` revient à P3.
