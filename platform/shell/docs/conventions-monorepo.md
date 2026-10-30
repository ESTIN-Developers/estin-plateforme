# Conventions du monorepo

- **Propriétaire** : P3 — Coque et DevOps
- **Statut** : Brouillon publié (Sprint 0) — v0.2 : espace de travail, gabarit et CI livrés
- **Sources** : [cadre de travail](../../../docs/cadre-de-travail.md), [ADR-0001](../../../docs/adr/0001-monolithe-modulaire.md), [ADR-0002](../../../docs/adr/0002-stack-technique.md)

Ces conventions s'appliquent à toutes les équipes. Elles sont vérifiées par la revue de code et par
la CI (format, lint dont `enforce-module-boundaries`, tests, build).

## 1. Structure des dossiers

```text
/
├── platform/                  réservé aux équipes plateforme
│   ├── identity/              P1 — Identité et accès
│   ├── core-data/             P2 — Noyau de données
│   └── shell/                 P3 — Coque, design system, gabarit, CI/CD (détail : README de P3)
├── modules/                   un dossier par module métier
│   └── <module>/
│       ├── README.md          obligatoire
│       ├── contracts/         contrat OpenAPI 3.1 du module (avant tout code)
│       ├── backend/           module NestJS           (paquet @estin/<module>-backend)
│       ├── frontend/          pages et composants     (paquet @estin/<module>-frontend)
│       └── prisma/            (à venir) schéma et migrations du schéma PostgreSQL du module
├── docs/
│   ├── adr/                   décisions d'architecture (comité)
│   └── coordination/          interfaces entre équipes, journal du Scrum of Scrums
├── .github/                   modèles et workflows (P3)
├── package.json, pnpm-workspace.yaml, nx.json, tsconfig.base.json,
│   eslint.config.mjs, .prettierrc.json, .nvmrc       configuration racine (P3)
└── pnpm-lock.yaml             verrou des dépendances, commité
```

La forme de `modules/<module>/` est celle produite par `pnpm module:creer` (gabarit de P3). En cas
d'écart, le gabarit fait foi. Tout dossier contenant un `package.json` sous `platform/` ou
`modules/` est un paquet de l'espace de travail pnpm et un projet Nx.

Règles :

- Une équipe n'écrit que dans son dossier. Le reste passe par une PR approuvée par le propriétaire
  (voir `.github/CODEOWNERS`).
- La configuration racine (`package.json`, `pnpm-workspace.yaml`, `nx.json`, `tsconfig.base.json`,
  `.github/workflows/`) appartient à P3. Besoin d'y changer quelque chose : une ligne dans
  [interfaces.md](../../../docs/coordination/interfaces.md) ou un ticket `platform-request`.
- Pas de dossier « commun » fourre-tout : un code partagé devient un paquet publié par son équipe
  propriétaire, avec un README.

## 2. Nommage

| Élément | Règle | Exemple |
|---|---|---|
| Dossier de module | kebab-case, sans accent, nom court du domaine ; `identity`, `core-data`, `shell` et `connexion` (page de la coque) réservés | `modules/emploi-du-temps/` |
| Identifiant de module | identique au nom du dossier | `emploi-du-temps` |
| Paquet | `@estin/<périmètre>-<nom>` | `@estin/stages-backend`, `@estin/identity-auth` |
| Préfixe d'API | `/api/v1/<module>/…` | `/api/v1/stages/offers` |
| Ressources d'API | nom au pluriel, anglais, kebab-case ([règles de P1](../../identity/docs/routes-passerelle.md)) | `/api/v1/pfe/proposed-subjects` |
| Schéma PostgreSQL | identifiant du module en snake_case | `emploi_du_temps` |
| Route de la coque | `/<module>/…` | `/stages/offres/42` |
| Tags Nx | `scope:module`, `scope:<module>`, `type:backend` ou `type:frontend` ([frontières](frontieres-nx.md)) | `scope:stages`, `type:backend` |
| Code d'erreur | `<DOMAINE>_<CAUSE>`, majuscules, anglais ([format d'erreur](../errors/README.md)) | `STAGES_OFFER_EXPIRED` |
| Fichiers TypeScript | kebab-case | `offre-stage.service.ts` |
| Identifiants de code | anglais, camelCase / PascalCase | `InternshipOfferService` |

Les textes visibles par l'utilisateur sont en français ; les identifiants de code restent en anglais.

## 3. Frontières entre modules

- Un module n'importe jamais le code d'un autre module. Il appelle son API publique
  (`/api/v1/<autre-module>/…`). Un besoin de code partagé devient un paquet du socle (`scope:platform`).
- Les données de référence (étudiants, enseignants, promotions, salles…) se lisent uniquement via
  l'API du noyau (P2).
- Un module ne lit ni n'écrit les tables d'un autre schéma PostgreSQL.
- Règle Nx active : un projet `scope:X` ne dépend que de `scope:X` et de `scope:platform` ; un
  `type:frontend` ne dépend jamais d'un `type:backend`. Détail : [frontieres-nx.md](frontieres-nx.md).

## 4. Branches

- `main` est protégée : pas de push direct, fusion par PR uniquement, CI verte obligatoire.
- Une branche par fonctionnalité, courte (idéalement moins de 3 jours), nommée
  `<type>/<module>-<sujet-court>` :

| Type | Usage | Exemple |
|---|---|---|
| `feat/` | nouvelle fonctionnalité | `feat/stages-depot-convention` |
| `fix/` | correction | `fix/pfe-tri-sujets` |
| `docs/` | documentation seule | `docs/shell-guide-integration` |
| `chore/` | outillage, dépendances | `chore/shell-maj-node` |
| `contract/` | modification d'un contrat OpenAPI seul | `contract/core-data-salles` |

- On met sa branche à jour depuis `main` (rebase ou merge) avant de demander la revue.
- Fusion en « squash and merge » : un commit par PR dans `main`, au format Conventional Commits.

## 5. Commits

Format [Conventional Commits](https://www.conventionalcommits.org/fr/), préfixé par le périmètre :

```text
<type>(<périmètre>): <résumé à l'impératif, en français>

feat(stages): ajouter le dépôt de convention
fix(identity): refuser un jeton expiré
docs(shell): publier le guide d'intégration
```

Types admis : `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`, `build`, `perf`.
Un changement cassant d'un contrat publié porte `!` (`feat(core-data)!: …`) et exige un ADR, `/v2`
et un préavis d'un sprint.

## 6. Revue de code

| PR | Approbations requises |
|---|---|
| Ne touche que `modules/<module>/` | 1, de préférence un membre d'une autre équipe |
| Touche `platform/` | 2, dont une de l'équipe propriétaire (CODEOWNERS) |
| Touche la configuration racine ou `.github/` | 2, dont une de P3 |
| Touche `docs/adr/` | comité d'architecture |

Avant de demander la revue, l'auteur :

- remplit le [modèle de PR](../../../.github/pull_request_template.md) (Definition of Done) ;
- garde la PR petite (cible : moins de 400 lignes modifiées hors fichiers générés) ;
- lie la story ou le ticket.

Le relecteur vérifie, dans cet ordre :

1. **Frontières** : aucun import d'un autre module, aucune table d'un autre schéma.
2. **Contrat** : le contrat OpenAPI est à jour et le code y est conforme ; aucun changement cassant.
3. **Sécurité** : chaque endpoint déclare un rôle (fermé par défaut) ; aucun secret dans le code ;
   entrées validées.
4. **Erreurs** : toutes les réponses d'erreur suivent le [format commun](../errors/README.md).
5. **Interface** : composants du [design system](../ui/README.md) uniquement, libellés
   en français, accessibilité.
6. **Tests** : logique métier testée, au moins un test d'intégration par endpoint.
7. **Données** : aucune donnée réelle (loi 18-07).

Délai de revue visé : une séance de travail. Un commentaire bloquant est préfixé `[bloquant]` ; les
autres sont des suggestions que l'auteur peut refuser en le disant.

## 7. Versions des contrats

- Contrat publié au Sprint 0 = `v1`. Les ajouts non cassants (nouveau champ optionnel, nouvel
  endpoint) restent en `v1` et font l'objet d'une note de version.
- Supprimer ou renommer un champ, changer un type, durcir une validation : changement cassant →
  `/v2`, ADR, annonce au Scrum of Scrums un sprint à l'avance.

## 8. Ajouter un paquet à l'espace de travail

Pour un module métier : `pnpm module:creer` fait tout. Pour un paquet du socle (P1, P2, P3), créer
un dossier avec un `package.json` sous `platform/<équipe>/` — il est pris en compte par pnpm et Nx
sans toucher à la configuration racine. Modèle à copier : [`platform/shell/nest/`](../nest/).

```json
{
  "name": "@estin/identity-auth",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "exports": {
    ".": {
      "@estin/source": "./src/index.ts",
      "types": "./dist/index.d.ts",
      "default": "./dist/index.js"
    }
  },
  "scripts": {
    "build": "tsc -p tsconfig.build.json",
    "lint": "eslint .",
    "test": "vitest run"
  },
  "nx": { "tags": ["scope:platform", "scope:identity", "type:backend"] }
}
```

| Règle | Pourquoi |
|---|---|
| ESM (`"type": "module"`), imports relatifs suffixés `.js` | NestJS 12 est ESM ; TypeScript en `module: nodenext` |
| `tsconfig.json` et `tsconfig.build.json` qui étendent `../../../tsconfig.base.json` | Options communes (strict, cibles, condition `@estin/source`) |
| Condition d'export `@estin/source` → `src/index.ts` | Tests et vérification de types sans compiler les dépendances |
| Scripts `build`, `lint`, `test` | Ce sont les cibles exécutées par Nx et la CI |
| Tags `scope:platform`, `scope:<équipe>`, `type:*` | Frontières ([frontieres-nx.md](frontieres-nx.md)) |
| Dépendances entre paquets : `"@estin/shell-errors": "workspace:*"` | Lien local pnpm |
| Versions exactes (sans `^`) pour les dépendances de développement | Reproductibilité ; `pnpm-lock.yaml` est commité |

Besoin d'une nouvelle dépendance lourde ou d'un nouvel outil : ADR (voir CLAUDE.md, « Stack »).
