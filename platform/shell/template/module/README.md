# __MODULE_LABEL__ (module `__module__`)

- **Identifiant** : `__module__` (dossier `modules/__module__/`, API `/api/v1/__module__/…`, pages `/__module__/…`)
- **Équipe** : _à compléter_
- **Référent de domaine** : _à compléter_

Créé depuis le gabarit de P3 (`pnpm module:creer`). Guide :
[platform/shell/docs/guide-integration-module.md](../../platform/shell/docs/guide-integration-module.md).

## Contenu

| Dossier | Paquet | Rôle |
|---|---|---|
| `contracts/openapi.yaml` | — | Contrat de l'API du module (à écrire **avant** le code) |
| `backend/` | `@estin/__module__-backend` | Module NestJS, importé par l'application hôte |
| `frontend/` | `@estin/__module__-frontend` | Pages React, affichées par la coque |

## Routes et rôles

Tenir cette matrice à jour (relue en revue, voir `platform/identity/docs/routes-passerelle.md`).

| Méthode et chemin | Rôles | Description |
|---|---|---|
| `GET /api/v1/__module__/health` | public | Sonde de santé |
| `GET /api/v1/__module__` | student, teacher, administration, department-head | Présentation du module |
| `GET /api/v1/__module__/greetings/{name}` | student, teacher, administration, department-head | Exemple avec validation (422) |

## Commandes

```bash
pnpm nx run-many -t lint test build -p @estin/__module__-backend @estin/__module__-frontend
pnpm dev    # coque sur http://localhost:3000/__module__, API sur http://localhost:3333/api/v1/__module__
```

## Données

Uniquement fictives (loi 18-07). Étudiants, enseignants, promotions et salles : lus via l'API du
noyau (P2), jamais recopiés ; ne stocker que leurs identifiants.
