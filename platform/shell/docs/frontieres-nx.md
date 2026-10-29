# Frontières entre projets : tags Nx

- **Propriétaire** : P3 — Coque et DevOps
- **Statut** : Brouillon publié (Sprint 0)
- **Règle appliquée par** : `@nx/enforce-module-boundaries` dans [`eslint.config.mjs`](../../../eslint.config.mjs), exécutée par `pnpm lint` et par la CI

Principe du cadre de travail : **un module n'accède jamais au code d'un autre module**. Ce n'est plus
seulement vérifié en revue : un import interdit fait échouer le lint, donc la PR.

## 1. Déclarer ses tags

Chaque paquet déclare ses tags dans son `package.json` :

```json
{
  "name": "@estin/stages-backend",
  "nx": { "tags": ["scope:module", "scope:stages", "type:backend"] }
}
```

Le gabarit (`pnpm module:creer`) le fait pour vous. Un paquet sans tag `scope:*` n'est contraint par
rien : la revue de P3 le refuse.

## 2. Les tags

| Tag | Porté par | Sens |
|---|---|---|
| `scope:platform` | paquets du socle : `@estin/shell-errors`, `@estin/shell-nest`, `@estin/shell-ui`, `@estin/identity-*` (P1), `@estin/core-data-*` (P2) | Code partagé, utilisable par tous |
| `scope:host` | `@estin/shell-api`, `@estin/shell-web` | Applications hôtes : elles assemblent socle et modules |
| `scope:module` | tout paquet sous `modules/` | Code d'un module métier |
| `scope:<nom>` | `scope:shell`, `scope:identity`, `scope:core-data`, `scope:<module>` | Équipe ou module propriétaire. Pour un module, `<nom>` = nom du dossier `modules/<nom>` |
| `type:backend` | code NestJS / Node | Ne s'importe jamais dans un frontend |
| `type:frontend` | pages et applications React | N'importe jamais de backend |
| `type:ui` | design system | Composants React partagés |
| `type:lib` | bibliothèque sans framework (types, schémas) | Utilisable partout |

## 3. Les règles

| Un projet tagué… | … ne peut dépendre que de | Pourquoi |
|---|---|---|
| `scope:platform` | `scope:platform` | Le socle ne connaît pas les modules |
| `scope:host` | `scope:platform`, `scope:module` | Seules les applications hôtes branchent les modules |
| `scope:module` | `scope:module`, `scope:platform` | Pas d'import de l'application hôte |
| `scope:<module>` | `scope:<module>`, `scope:platform` | **Un module n'importe jamais un autre module** |
| `type:frontend` | tout sauf `type:backend` | Pas de code serveur dans le navigateur |
| `type:backend` | tout sauf `type:frontend`, `type:ui` | Pas de React côté serveur |

Les règles `scope:<module>` sont générées à partir des dossiers de `modules/` : créer un module
ne demande aucune modification de la configuration racine.

Pour échanger avec un autre module : appeler son API publique (`/api/v1/<autre-module>/…`). Pour lire
étudiants, enseignants, promotions, salles : l'API du noyau (P2).

## 4. Ce que dit l'erreur

```text
modules/stages/backend/src/stages.service.ts
  3:1  error  A project tagged with "scope:stages" can only depend on libs tagged with "scope:stages", "scope:platform"  @nx/enforce-module-boundaries
```

Supprimer l'import et passer par l'API. Si un vrai besoin de partage apparaît, ouvrir un ticket
`platform-request` : le code partagé devient un paquet du socle, publié par son équipe propriétaire.

## 5. Voir le graphe

```bash
pnpm graphe
```
