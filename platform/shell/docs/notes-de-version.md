# Notes de version — P3 Coque et DevOps

## 0.2.0 — Portail aux couleurs de l'ESTIN (2026-10-30)

La page d'accueil `/` devient le **portail public** de la plateforme. Il reprend l'identité du site
officiel [estin.dz](https://estin.dz/) (bleu marine et rouge, bandeau d'accès rapides, rubriques
Actualités, pied de page en colonnes) avec un contenu propre à la plateforme. Aucun texte ni photo
du site n'est repris ; le logo officiel n'est pas copié (pas de licence connue) : un logotype texte
« ESTIN » en tient lieu jusqu'à ce que l'école fournisse le fichier.

### Livré

| Élément | Où | Pour qui |
|---|---|---|
| Portail : bannière de connexion, accès rapides, modules (« Disponible » / « Bientôt »), annonces fictives, aide | [`web/src/portail/`](../web/src/portail/), route `/` | toutes |
| Page `/connexion` (point d'entrée du futur flux PKCE de P1, message « Bientôt disponible ») | `web/src/app/(portail)/connexion/` | P1, toutes |
| Deux mises en page : `(portail)` (en-tête ESTIN, sans menu latéral) et `(coque)` (pages des modules, `AppShell` inchangé) | `web/src/app/` | — |
| Jetons du design system aux couleurs de l'ESTIN : `--ds-color-primary` passe à `#192f59` ; nouveaux `--ds-color-primary-soft`, `--ds-color-accent` (`#ed4d3b`, décor seulement), `--ds-color-accent-strong` (`#c2372a`, texte et boutons d'appel, contraste AA) ; Poppins en tête de pile si installée | [`ui/src/styles.css`](../ui/src/styles.css) | équipes frontend |
| Identifiant de module `connexion` réservé (`pnpm module:creer` le refuse) | `tools/creer-module.mjs` | équipes métier |

### Ce qui change pour les équipes métier

- **Rien à modifier.** Les pages des modules restent sous `/<module>` avec le menu latéral ; seul le
  bleu de l'en-tête et des boutons primaires change de teinte (jeton `--ds-color-primary`).
- Un module branché apparaît automatiquement sur le portail. Les modules attendus (`scolarite`,
  `emploi-du-temps`, `stages`, `pfe`) y figurent déjà en « Bientôt » : utilisez **exactement** ces
  identifiants pour que votre carte passe en « Disponible ».

### Exemple d'utilisation

```bash
pnpm module:creer stages "Stages"
pnpm install && pnpm dev     # http://localhost:3000 : la carte « Stages » passe en « Disponible »
```

Pour donner une description à la carte, la renseigner dans le manifeste du module :

```ts
export const stagesModule = defineModule({
  id: 'stages',
  label: 'Stages',
  description: 'Offres, candidatures et conventions de stage.',
  pages: [{ path: '', title: 'Stages', component: HomePage }],
});
```

### À suivre

- Bouton « Se connecter » branché sur le flux PKCE de P1 (client `estin-shell`) au Sprint 1.
- Annonces servies par un module d'actualités plutôt qu'en dur dans la coque.
- Logo officiel à intégrer dès qu'il est fourni avec une autorisation d'usage.

## 0.1.0 — Sprint 0 (2026-10-29)

Première version du socle « coque et DevOps ». Tout est en **brouillon publié** jusqu'à la
Sprint Review ; ensuite, règle de stabilité (changement cassant = `/v2` + préavis d'un sprint).

### Livré

| Élément | Où | Pour qui |
|---|---|---|
| Espace de travail pnpm 12 + Nx 23 (Node 24.15, TypeScript 6.0, ESLint 10, Prettier 3, Vitest 5) | racine | toutes les équipes |
| Frontières entre modules vérifiées par le lint (`scope:platform`, `scope:host`, `scope:module`, `scope:<nom>`) | [frontieres-nx.md](frontieres-nx.md) | toutes |
| Format d'erreur commun : JSON Schema, catalogue, exemples, types | [`errors/`](../errors/README.md) | toutes, dont P1 et P2 |
| Socle NestJS : `/api/v1`, filtre d'erreurs, `X-Request-Id`, guard global fermé par défaut (provisoire), `createModuleTestApp` | [`nest/`](../nest/src/index.ts) | équipes backend, P1 |
| Coque Next.js 16 (App Router) : menu, mise en page, pages des modules sous `/<module>` | [`web/`](../web/) | toutes |
| Application NestJS 12 hôte | [`api/`](../api/) | toutes |
| Design system v0.1 : `AppShell`, `PageHeader`, `Button`, `TextField`, `DataTable`, `Alert` | [`ui/`](../ui/README.md) | équipes frontend |
| Gabarit de module + `pnpm module:creer` ; exemple `modules/hello` | [`template/`](../template/module/) | équipes métier |
| CI GitHub Actions : format, lint, tests, build avec `nx affected` | `.github/workflows/ci.yml` | toutes |
| Docker Compose de développement : PostgreSQL 18.6, Keycloak 26.8.1, Caddy 2.11.7, mock Prism | [`infra/`](../infra/README.md) | toutes |
| Guide d'intégration d'un module | [guide-integration-module.md](guide-integration-module.md) | équipes métier |

### Exemple d'utilisation

```bash
pnpm install
pnpm module:creer stages "Stages"
pnpm install && pnpm dev     # http://localhost:3000/stages
```

### Provisoire — à suivre

- **`@Public()` et `@Roles()` sont importés de `@estin/shell-nest`** en attendant
  `@estin/identity-auth` (P1). À la livraison de P1 : la coque branche le vrai guard dans
  `ShellAuthModule` ; les modules remplacent l'import par celui de P1 (même nom, même usage). P3
  fera le remplacement dans `modules/hello` et le gabarit, et l'annoncera au Scrum of Scrums.
- D'ici là, toute route `@Roles(...)` répond `401` (fermé par défaut, aucun jeton vérifiable).
- La coque n'a pas encore d'écran de connexion (client `estin-shell` de P1, PKCE) : sprint suivant.
- Le référentiel est servi par un mock Prism (`/api/v1/core-data/*`) jusqu'à son intégration dans
  l'application hôte par P2.
