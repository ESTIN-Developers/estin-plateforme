# Design system ESTIN — `@estin/shell-ui`

- **Propriétaire** : P3 — Coque et DevOps
- **Statut** : Brouillon publié (Sprint 0) — v0.1
- **Standard du cadre** : « Interface : composants du design system uniquement ; en français »

Ce paquet fournit les composants React de la plateforme, leurs jetons de style, le contrat des
modules frontend (`defineModule`) et le client d'API. La coque importe la feuille de style une fois ;
les modules **composent** ces composants et n'écrivent pas de CSS global.

```ts
import { Button, TextField, DataTable, PageHeader, Alert, apiGet } from '@estin/shell-ui';
```

## 1. Principes

1. **Français partout** : libellés, messages, textes d'aide, titres de tableaux. Les noms de props
   restent en anglais.
2. **Accessible par construction** : chaque champ a un libellé visible, chaque tableau un titre,
   chaque page un seul `h1` ; le focus clavier est toujours visible ; contraste AA minimum.
3. **Une action principale par écran** (bouton `primary`) ; les autres en `secondary` ou `ghost`.
4. **Erreurs au format commun** : une erreur `VALIDATION_FAILED` s'affiche sous les champs
   (`detail.fields[].message`), toute autre erreur dans une `Alert` avec le `message` de l'API.
5. **Pas de valeur en dur** : couleurs, espacements et typographie viennent des jetons CSS.

## 2. Jetons

Définis dans [`src/styles.css`](src/styles.css), en variables CSS `--ds-*` :

| Famille | Jetons | Usage |
|---|---|---|
| Couleurs | `--ds-color-primary`, `-primary-soft`, `-accent`, `-accent-strong`, `-danger`, `-success`, `-warning`, `-text`, `-text-muted`, `-border`, `-surface`, `-background`, `-focus` | Bleu marine ESTIN `#192f59` pour l'action principale ; rouge ESTIN `#ed4d3b` en décor seulement, `-accent-strong` (`#c2372a`) pour un texte ou un bouton d'appel ; `-danger` réservé aux erreurs et actions destructrices |
| Typographie | `--ds-font-family` (police système), `--ds-font-size-sm/md/lg/xl` | Corps 16 px |
| Espacements | `--ds-space-1` à `--ds-space-8` (multiples de 4 px) | Marges et gouttières |
| Divers | `--ds-radius` (6 px), `--ds-sidebar-width` | |

## 3. Composants

### 3.1 Mise en page — `AppShell`, `PageHeader`

`AppShell` est la mise en page de la coque (utilisée par P3, pas par les modules) : en-tête, menu
des modules, contenu principal, lien d'évitement « Aller au contenu ». Responsive : sous 768 px,
le menu passe au-dessus du contenu.

Chaque page de module commence par un `PageHeader` :

| Prop | Type | Obligatoire | Description |
|---|---|---|---|
| `title` | `string` | oui | Titre de la page, rendu en `h1` (un seul par page) |
| `description` | `string` | non | Phrase d'introduction |
| `actions` | `ReactNode` | non | Boutons d'action de la page, alignés à droite |

```tsx
<PageHeader
  title="Offres de stage"
  description="Offres publiées pour l'année 2026-2027."
  actions={<Button onClick={create}>Nouvelle offre</Button>}
/>
```

### 3.2 Bouton — `Button`

| Prop | Type | Défaut | Description |
|---|---|---|---|
| `variant` | `'primary' \| 'secondary' \| 'danger' \| 'ghost'` | `'primary'` | `danger` : suppression, refus |
| `size` | `'md' \| 'sm'` | `'md'` | `sm` dans les tableaux |
| `loading` | `boolean` | `false` | Désactive le bouton, affiche « Chargement… », `aria-busy` |
| `type` | `'button' \| 'submit' \| 'reset'` | `'button'` | `submit` uniquement dans un formulaire |
| + attributs HTML de `<button>` | | | `onClick`, `disabled`… |

Règles : libellé = verbe à l'infinitif (« Enregistrer », « Supprimer l'offre ») ; hauteur
minimale 40 px (cible tactile) ; une action destructrice demande confirmation.

### 3.3 Champ de formulaire — `TextField`

| Prop | Type | Obligatoire | Description |
|---|---|---|---|
| `label` | `string` | oui | Libellé visible, relié au champ |
| `name` | `string` | oui | Nom du champ = chemin attendu dans `detail.fields[].path` |
| `hint` | `string` | non | Aide (format, exemple), annoncée par les lecteurs d'écran |
| `error` | `string` | non | Message d'erreur, affiché sous le champ, `aria-invalid` |
| `required` | `boolean` | non | Ajoute « (obligatoire) » au libellé |
| + attributs HTML de `<input>` | | | `type`, `value`, `onChange`, `autoComplete`… |

```tsx
const fieldError = (path: string) =>
  error?.code === 'VALIDATION_FAILED'
    ? (error.detail as ValidationDetail).fields.find((f) => f.path === path)?.message
    : undefined;

<TextField label="Intitulé de l'offre" name="title" required error={fieldError('title')} />
```

Prochaines versions : liste déroulante, case à cocher, zone de texte, date (même contrat de props).

### 3.4 Tableau — `DataTable`

| Prop | Type | Obligatoire | Description |
|---|---|---|---|
| `caption` | `string` | oui | Titre du tableau (accessibilité) |
| `hideCaption` | `boolean` | non | Masque visuellement le titre (il reste lu) |
| `columns` | `DataTableColumn<T>[]` | oui | `key`, `header` (français), `render?`, `align?` |
| `rows` | `T[]` | oui | Données |
| `getRowKey` | `(row: T) => string` | oui | Identifiant unique de la ligne (ex. `etu-0001`) |
| `emptyMessage` | `string` | non | Défaut : « Aucune donnée à afficher. » |

Règles : nombres et montants alignés à droite (`align: 'right'`) ; dates au format `jj/mm/aaaa` ;
défilement horizontal automatique sur petit écran. Prochaines versions : tri, pagination
(alignée sur `page` / `pageSize` du référentiel P2), sélection.

### 3.5 Message — `Alert`

| Prop | Type | Défaut | Description |
|---|---|---|---|
| `tone` | `'info' \| 'success' \| 'warning' \| 'error'` | `'info'` | `error` et `warning` sont annoncés immédiatement (`role="alert"`) |
| `title` | `string` | — | Titre court |

## 4. Contrat d'un module frontend

```ts
export const stagesModule = defineModule({
  id: 'stages',                 // = dossier modules/stages = préfixe /api/v1/stages
  label: 'Stages',              // entrée du menu
  description: 'Offres, candidatures et conventions de stage.',
  pages: [
    { path: '', title: 'Stages', component: HomePage },
    { path: 'offres/:id', title: 'Offre de stage', component: OfferPage },
  ],
});
```

La coque affiche la page sous `/<id>/<path>` et passe les segments `:param` dans `props.params`.

## 5. Client d'API

`apiGet<T>(path)`, `apiSend<T>(method, path, body?)` : chemins relatifs `/api/v1/…` uniquement ;
toute erreur devient une `ApiClientError` (`status`, `code`, `message`, `detail`). C'est le seul
endroit où la coque ajoutera le jeton d'accès.

## 6. Évolution

Ajout d'un composant ou d'une prop facultative : non cassant, note de version. Renommer ou retirer
une prop : cassant, annonce au Scrum of Scrums un sprint à l'avance. Demander un composant :
ticket `platform-request`.
