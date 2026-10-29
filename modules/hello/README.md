# Hello module (module `hello`)

- **Identifiant** : `hello` (dossier `modules/hello/`, API `/api/v1/hello/…`, pages `/hello/…`)
- **Équipe** : P3 — Coque et DevOps (module de démonstration)
- **Rôle** : exemple de référence du gabarit ; à copier, pas à modifier

Créé depuis le gabarit de P3 (`pnpm module:creer`). Guide :
[platform/shell/docs/guide-integration-module.md](../../platform/shell/docs/guide-integration-module.md).

## Contenu

| Dossier | Paquet | Rôle |
|---|---|---|
| `contracts/openapi.yaml` | — | Contrat de l'API du module (à écrire **avant** le code) |
| `backend/` | `@estin/hello-backend` | Module NestJS, importé par l'application hôte |
| `frontend/` | `@estin/hello-frontend` | Pages React, affichées par la coque |

## Routes et rôles

Tenir cette matrice à jour (relue en revue, voir `platform/identity/docs/routes-passerelle.md`).

| Méthode et chemin | Rôles | Description |
|---|---|---|
| `GET /api/v1/hello/health` | public | Sonde de santé |
| `GET /api/v1/hello` | public (exception de démonstration, voir ci-dessous) | Présentation du module |
| `GET /api/v1/hello/greetings/{name}` | student, teacher, administration, department-head | Exemple avec validation (422) |

## Commandes

```bash
pnpm nx run-many -t lint test build -p @estin/hello-backend @estin/hello-frontend
pnpm dev    # coque sur http://localhost:3000/hello, API sur http://localhost:3333/api/v1/hello
```

## Données

Uniquement fictives (loi 18-07). Étudiants, enseignants, promotions et salles : lus via l'API du
noyau (P2), jamais recopiés ; ne stocker que leurs identifiants.

## Écarts avec le gabarit

« Hello module » est le résultat de `pnpm module:creer hello "Hello module"`, avec trois écarts
voulus pour la démonstration du Sprint 0 :

1. `GET /api/v1/hello` est `@Public()` pour que la coque l'affiche sans authentification. Dans un
   module métier, `@Public()` est réservé à la sonde `health` (règle de P1) ; cette exception sera
   retirée quand la connexion sera branchée dans la coque.
2. La page d'accueil affiche la réponse de `GET /api/v1/hello` au lieu de la sonde de santé.
3. Le message de salutation est « Bonjour depuis Hello module ! ».
