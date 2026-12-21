# Notes de version — Module PFE

## 0.3.1 — Corrections de la recette dans la coque (2026-12-21)

Recette de toutes les pages dans la coque, avec les comptes de test de P1 (étudiant, enseignant,
chef de département, président de jury, scolarité, compte sans rôle). Corrections :

- **Heures décalées sur un PostgreSQL hors UTC** : l'adaptateur `pg` de Prisma enregistrait et
  relisait les instants sans leur fuseau ; sur un serveur réglé sur l'heure d'Algérie, chaque instant
  était décalé d'une heure en base (dépôts, journal, soutenances). Les sessions du module sont
  désormais en UTC (`PfePrismaService`) ; test `pfe-prisma.service.db.spec.ts`.
- **Jurys (paramètres)** : un enseignant retiré des jurys s'affichait « — » ; la liste des décisions
  donne maintenant ses noms. Enregistrer sans identifiant affichait « Cette adresse d'API n'existe
  pas » : le champ est signalé sans appel.
- **Export PDF des affectations** : le total pouvait se retrouver seul sur une dernière page, sous
  un en-tête de tableau vide ; la dernière ligne l'accompagne désormais.
- **Export CSV du journal** : dates à l'heure de l'établissement (« 2026-12-21 08:03 »), comme à
  l'écran, et non plus en UTC.
- **Messages** : « au moins 10 caractères » (remarque, motif de refus) et « au moins 5 caractères »
  (motif d'annulation) au lieu de « Écrivez… » ; plus de format technique (`AAAA-MM-JJ`, `HH:MM`,
  `sal-…`) sous les sélecteurs de date, de créneau et de salle.
- **Libellés** : le personnel de la scolarité, absent du référentiel, apparaît « Scolarité
  (adm-0001) » dans les historiques et le journal ; « soutient le … (Salle de TP C101) » au lieu de
  « salle Salle de TP C101 » ; « Pas encore possible » pour la soutenance d'un dossier incomplet, sur
  la fiche comme dans la liste.

**Contrat 0.3.0** : `JuryEligibility` gagne `teacher` (`Person`, noms `null` si P2 est
injoignable) ; description de l'export CSV du journal (colonne `Date`). Aucune route ni règle
d'accès ne change.

## 0.3.0 — Module de la coque, design system commun (2026-12-19)

PFE redevient un module de la plateforme (ADR-0002 : une seule application hôte). L'API, les règles
métier, la base et le contrat (0.2.2) ne changent pas.

- **Dans la coque** : pages sous `/pfe`, entrée « PFE » du menu, tuile « Disponible » du portail ;
  `PfeModule` est servi par l'API hôte. L'application web `@estin/pfe-web`, l'API autonome et la
  feuille `sceau.css` sont retirées (gardées sur `feature/pfe-module`).
- **Design system de P3** : les pages utilisent `@estin/shell-ui` par une couche mince
  (`frontend/src/ui/`), sans feuille de style propre.
- **Navigation par rôle** au-dessus de chaque page ; une page d'un autre rôle n'est pas rendue.
- **Connexion** : celle de la coque (P1) ; une session expirée renvoie vers `/connexion?retour=…`.
- **Perdu par rapport à 0.2.2** : nombre d'avis non lus dans l'en-tête, tableaux en fiches sur
  téléphone, en-têtes de ligne des tableaux (demandes à P3).
- **Dépend de P3** : transmission du jeton de la session aux appels `/api/v1/…` des pages.

Exemple, une page du module :

```tsx
import { Button, PageHeader } from '../../ui'; // composants de @estin/shell-ui
```

## 0.2.2 — Corrections de la deuxième recette (2026-12-18)

Deuxième passage de la recette de l'interface (six tailles d'écran) et revue de code des
corrections. Corrigé :

- **Chaque espace réservé à ses rôles** : une page de l'espace étudiant, enseignant (enseignant ou
  chef de département) ou scolarité ouverte avec un autre rôle affiche « Vous n'avez pas accès à
  cette page » dans l'espace de la personne, avec « Revenir à mon espace » : aucune donnée chargée,
  aucune action proposée. L'accueil et les avis restent ouverts à tous ; l'API vérifie toujours
  chaque appel.
- **Session** : après un quart d'heure sans activité, le premier changement de page ne renvoie
  plus vers la connexion. Le jeton d'accès renouvelé par le proxy est bien relu par la page
  rendue (les morceaux de cookie effacés ne sont plus accolés à la session).
- **Retour à la page demandée** : sans session, une page ouverte par son adresse ramène, après la
  connexion, à cette page (chemin et filtres compris), et non plus à l'accueil.
- **Cotes d'un seul tenant** : une cote (`PFE-2027-014`, `S-0001`) ou un identifiant (`etu-0084`,
  `pro-2026-3cs-ia`…) ne se coupe plus en fin de ligne : tableaux, bandeaux, en-têtes, aide et
  erreur des champs, motifs (« Mes candidatures », fiche d'un sujet), messages de l'API, contrôles,
  texte des avis, remarques et observations. Seules les formes réelles sont concernées : un titre
  libre qui leur ressemble (« iot-2026-capteurs-… ») se coupe toujours à ses tirets.
- **Focus après chaque envoi** : sur le premier champ en erreur, sinon sur le message de l'API, ou
  sur la confirmation, dans tous les formulaires et panneaux (affectations, soutenances,
  candidatures, dépôts, paramètres, décisions, rappels, exports), y compris sur la page où l'envoi
  mène (planning après l'annulation d'une soutenance, soutenance programmée ou déplacée, « Mes
  sujets » après l'enregistrement d'un sujet). Un formulaire qui s'ouvre à la place de son bouton
  (« Demander des modifications », « Refuser le sujet », « Annuler la soutenance ») reçoit le
  focus sur son titre, et « Annuler » / « Fermer » le rend au bouton. « Marquer comme lu » n'affiche
  plus de bandeau : le focus passe au bouton de l'avis non lu suivant (sinon au titre « Mes avis »)
  et une annonce discrète dit « Avis marqué comme lu. ».
- **Annulation d'une affectation** : le bouton n'est plus proposé quand l'annulation est
  impossible ; la raison est donnée à sa place (« Non annulable : soutenance programmée »,
  « … soutenance tenue », « … pièces déposées »), selon la même règle que le refus de l'API. Une
  soutenance tenue n'est plus dite « programmée » : l'API répond « La soutenance a eu lieu
  (rapport déposé) : l'affectation ne peut plus être annulée. ».
- **Maximum de candidatures** : « Vous pouvez avoir 3 candidatures en attente au maximum » est dit
  exactement à l'étudiant qui peut candidater (dernière année, non affecté, candidatures
  ouvertes), sur l'accueil (qu'il ait déjà candidaté ou non) comme sur la fiche d'un sujet.
- **Détails** : boutons « Accepter » et « Refuser » nommés avec l'étudiant et la cote du sujet, de
  même que le panneau de refus et sa confirmation (« La candidature de … au sujet … est
  refusée. ») ;
  « Pièces du dossier » tient à 1 280 px (le nom du fichier passe à la ligne après un « _ ») ;
  singulier pour 0 et 1 (« 1 non lu », « 1 programmée », « 1 place ») ; un seul lien « Parcourir
  les sujets » sur « Mes candidatures » vide ; le nombre d'avis non lus de l'en-tête suit
  « Marquer comme lu » et « Tout marquer comme lu » sans rechargement (plus de nombre une fois
  tout lu) ; sur un téléphone, une fiche de tableau n'affiche plus de libellé sans valeur
  (« Action » sans action possible, sur « Mes candidatures » comme ailleurs).
- **Menu sur téléphone et tablette** (moins de 900 px) : l'en-tête tient sur une ligne jusqu'à
  320 px (logo, « Avis », initiales, bouton « Menu ») et le contenu prend toute la largeur. Le
  bouton « Menu » ouvre les entrées de l'espace en panneau sous l'en-tête (lignes de 48 px, page
  courante marquée, nombres en pastille) ; Échap, un toucher sur la page voilée ou le focus qui
  sort du menu le ferment. Le voile couvre la page : un toucher dessus ferme seulement le menu,
  sans jamais atteindre le lien ou le bouton qui est dessous ; « Avis » et le menu du compte, dans
  l'en-tête, restent utilisables et ferment le menu. Le menu ne se coupe plus sur deux lignes
  au-dessus du contenu.

### Pour les intégrateurs

- **Contrat 0.2.2** ([`contracts/openapi.yaml`](contracts/openapi.yaml), `info.version`) : ajouts
  compatibles, mêmes 64 opérations et mêmes `x-roles`. Régénérer les types tirés du contrat.
  - `AssignmentRow.cancellationBlocker` : `defense-scheduled` (soutenance programmée, à annuler
    d'abord), `defense-held` (soutenance tenue, rapport déposé), `documents` (pièces déposées) ou
    `null` (annulable). Même règle que le refus `409` de `cancelAssignment`, qui a un nouveau
    message pour une soutenance tenue.
  - `StudentDashboard.canApply` (booléen) : l'étudiant peut candidater dans la campagne en cours
    (niveau 3CS, inscrit, année en cours ; non affecté ; candidatures ouvertes) ; `false` sans
    campagne en cours ou si le référentiel ne répond pas. Mêmes règles que
    `getSubjectEligibility`, sujet mis à part.
  - Les deux champs sont toujours renvoyés.
- **Manifeste des pages** (`@estin/pfe-frontend/ui`) : `ModulePage.roles` devient obligatoire
  (liste non vide de rôles, ou `ANY_ROLE` pour une page ouverte à tous) ; `defineModule` refuse
  une page sans rôles ; `pageAllows(page, rôles)` dit si une personne peut ouvrir la page (une page
  sans déclaration valable reste fermée).
- **Kit d'interface** : `Ref` et `keepRefs` (cotes d'un seul tenant, classe `.nobr` de
  `sceau.css`), appliqués d'office par `DataTable`, `Alert`, `PageHeader`, `TextField` et
  `FormErrorAlert` ; `DataTable` marque `is-blank` une cellule sans valeur (`false`, `null`,
  chaîne vide), masquée dans les fiches du téléphone ; `Alert` reçoit une `ref` et devient alors focalisable ; `Button` reçoit une
  `ref` (le bouton lui-même) et, en chargement, reprend le focus s'il est resté sur la page ;
  crochets `useErrorFocus`, `useFocusWhen`, `useFocusOnOpen` (titre d'un panneau ouvert) et
  `useReturnFocus` (focus rendu au bouton qui revient à la fermeture d'un panneau)
  (`frontend/src/submit-focus.ts`) ; `NavToggle` (bouton « Menu » d'un écran
  étroit : `aria-expanded`, `aria-controls`, attribut `data-open` posé sur le menu commandé) ;
  avis lus annoncés à la coque : la page des avis émet `NOTIFICATIONS_READ_EVENT`
  (`CustomEvent` sur `window`, détail `{ marked: 1 | 'all' }`, `announceNotificationsRead`)
  après chaque marquage réussi, et `useUnreadNotifications(nombreDuServeur)` (composant client)
  rend le nombre suivi ; `unreadAfterRead` en donne la règle (jamais négatif, inconnu reste
  inconnu).
- **Application web** : une page d'un autre espace répond `200` avec le refus dans l'application
  (pas `403` : `forbidden()` de Next demande `experimental.authInterrupts`). Le proxy pose l'en-tête
  `x-pfe-requested-path` sur chaque page `/pfe` qu'il laisse passer (jamais repris du navigateur) ;
  la mise en page le relit, validé comme `returnTo` (chemins `/pfe…` seulement).
- Pas de migration.

## 0.2.1 — Corrections de la recette (2026-12-18)

Recette complète du 2026-12-18 : 1 200 vérifications de l'API (parcours complet, matrice des
64 routes × 9 identités sans écart, cas interdits, concurrence) et audit de l'interface à six
tailles d'écran (360 à 1 920 px). Corrigé :

- **Candidatures réservées aux étudiants de dernière année** (niveau 3CS, inscrits, année en cours
  selon P2), comme dans l'ancienne application ; vérifié à la candidature et à l'acceptation ; P2
  injoignable → `503`. Le jeu de démonstration suit cette règle (voir README).
- **Saisie** : caractères de contrôle refusés (`422` au lieu d'une erreur 500), cotes impossibles
  → `404`, calendrier de campagne dans l'ordre, plages de soutenance passées refusées.
- **Règles** : éligibilité d'un sujet invisible avant sa publication ; message de retrait selon la
  phase ; « Rapports à déposer » compté dès le début de la soutenance ; fin de PDF vérifiée.
- **Interface** : tableaux lisibles sur téléphone (lignes empilées) et défilement signalé sur
  tablette, menu qui ne s'étire plus, onglets et filtres espacés et conservés dans l'adresse,
  zones de texte multilignes pour les textes longs, compteurs du menu alignés sur les listes,
  formulaire de rapport fermé avant la soutenance et sans décision présélectionnée, avertissement
  quand les propositions sont closes, focus et récapitulatif d'erreurs, libellés harmonisés,
  logo chargé sans délai, espaces insécables de la typographie française.

Contrat : règles précisées dans les descriptions et réponses `503` documentées (candidature,
acceptation) ; mêmes opérations, schémas et `x-roles` (`info.version` resté 0.2.0). Pas de
migration.

## 0.2.0 — Application autonome au design d'origine (2026-12-18)

Décision du 2026-12-17 : PFE quitte la coque de P3. Il redevient une application autonome, avec le
design de l'ancienne application (« Sceau »), et garde tout le reste : règles métier, API, pages,
données, identités de P1 et référentiel de P2. Fiche : [README.md](README.md).

### Ce qui change

- **Une application à part entière, en deux processus** :
  - API `@estin/pfe-backend` démarrée seule (`src/main.ts`, `PfeAppModule`) : guard « fermé par
    défaut » de P1 (`@estin/identity-auth`, branché par le module lui-même), routes
    `/api/v1/identity/health` et `/me`, puis les routes `/api/v1/pfe/…` ; `configureApp` de
    `@estin/shell-nest` (préfixe `/api/v1`, format d'erreur commun, `X-Request-Id`). Port
    `PFE_API_PORT` (3333). Nouveaux scripts `dev` et `start`.
  - Application web `@estin/pfe-web` (nouveau paquet, `modules/pfe/web/`, Next.js 16.4.6, React
    19.3.1, port 3000) : affiche les 23 pages de `@estin/pfe-frontend` sous `/pfe`.
  - PFE est retiré de l'API et de la coque de P3 (`platform/shell/{api,web}` : `modules.ts` et
    dépendances) ; le portail de P3 l'affiche désormais « Bientôt ».
- **Design d'origine** : kit d'interface local `frontend/src/ui/` (`@estin/pfe-frontend/ui` :
  `Alert`, `Button`, `DataTable`, `PageHeader`, `TextField`, client d'API, manifeste des pages), avec
  la même API que les éléments de `@estin/shell-ui` qu'il remplace (les pages n'ont changé que
  leurs imports), rendu par la feuille d'origine `sceau.css` (`@estin/pfe-frontend/sceau.css`) ; polices
  Public Sans et Courier Prime ; cadre d'origine : en-tête bleu avec logo, menu de gauche par rôle
  avec compteurs, lien « Avis » avec les non-lus, menu du compte ; pages `/connexion`,
  `/acces-refuse` et 404 au même design. `@estin/shell-ui` n'est plus une dépendance du module.
- **Connexion P1 dans l'application** : Keycloak (realm `estin`), code d'autorisation + PKCE S256
  avec le client public `estin-shell`, bouton « Se connecter avec le compte ESTIN ». Jetons gardés
  côté serveur dans des cookies `httpOnly` chiffrés (AES-256-GCM), renouvelés avant leur échéance ;
  déconnexion close aussi chez Keycloak. Session échue en cours de route : retour à la connexion,
  puis à la page.
- **Relais d'API** : les pages appellent `/api/v1/…` sur l'adresse de l'application, qui relaie vers
  l'API en ajoutant le jeton. Les téléchargements (pièces, exports PDF, Excel, CSV) partent donc avec
  le jeton : l'écart « téléchargements sans jeton » de 0.1.0 est levé. Dépôts de 50 Mo en flux.
- **Durcissement** : garde des écritures venues d'un autre site (`Sec-Fetch-Site`, à défaut
  `Origin`), cookies `Secure` et `__Host-` en HTTPS, renouvellements simultanés regroupés, jeton
  d'identité contrôlé (`nonce`, `aud`/`azp`, `exp`), démarrage refusé en production sans secret de
  session ni origine `https://`, paramètre d'adresse mal encodé → 404 au lieu de 500. Next.js 16.4.6
  pour l'application web, au lieu de 16.4.3 (version de la coque, visée par un avis de sécurité).
- **Exports ajoutés** à `@estin/pfe-frontend` : `./ui`, `./sceau.css`, `PATHS`, `ROLE_LINKS`,
  `COMMON_LINKS` (le menu de l'application réutilise chemins et compteurs des pages).

### Ce qui ne change pas

- **Contrat d'API** [`contracts/openapi.yaml`](contracts/openapi.yaml) 0.2.0 : les mêmes 64
  opérations, chemins, rôles (`x-roles`) et codes d'erreur ; la matrice du README est inchangée.
- **Pages** : les mêmes 23 pages, aux mêmes chemins `/pfe/…`
  ([`contracts/pages.json`](contracts/pages.json)), mêmes comportements et mêmes textes.
- **Données** : schéma `pfe`, 13 tables, aucune nouvelle migration ; même jeu de démonstration ;
  pièces dans `PFE_STORAGE_DIR`. Une base 0.1.0 sert telle quelle.
- **Plateforme** : jetons, rôles et comptes de test de P1 ; référentiel de P2 (`CORE_DATA_URL`) ;
  bibliothèques serveur de P3 (`@estin/shell-nest`, `@estin/shell-errors`).

### Notes de migration (pour qui fait tourner PFE)

- **La coque de P3 ne sert plus `/pfe`**, et son API ne contient plus les routes PFE. Démarrer les
  deux processus de PFE (détail : README, « Démarrer en local ») :
  `pnpm nx run @estin/pfe-backend:dev` (ou `build` puis `pnpm --filter @estin/pfe-backend start`)
  et `pnpm --filter @estin/pfe-web dev` (ou `start` après `build`).
- **Ports** : API 3333 (`PFE_API_PORT`), application web 3000. La coque de P3 utilise les mêmes :
  ne pas lancer `pnpm dev` à la racine en même temps.
- **Keycloak obligatoire pour l'interface** : service `keycloak` du Docker Compose de P3, ou tout
  Keycloak avec le realm `estin` de P1 ; connexion avec les comptes de test de P1 (`estin-dev`).
- **Nouvelles variables** : API : `PFE_API_PORT` et celles de `@estin/identity-auth`
  (`IDENTITY_ISSUER_URL`, obligatoire en production ; `IDENTITY_AUDIENCE`, `IDENTITY_JWKS_URL`…),
  désormais lues par l'API PFE elle-même ; application web : `PFE_API_URL`, `IDENTITY_ISSUER_URL`,
  `IDENTITY_INTERNAL_URL`, `PFE_WEB_ORIGIN`, `PFE_WEB_SESSION_SECRET`. Valeurs par défaut : README.
- **En production** : `PFE_WEB_SESSION_SECRET` (au moins 32 caractères) et `PFE_WEB_ORIGIN` en
  `https://` sont exigés, sinon l'application web refuse de démarrer ; l'adresse réelle doit être
  déclarée dans le client Keycloak par P1 (demande dans `interfaces.md`). En passant de HTTP à HTTPS,
  les cookies de session changent de nom (`__Host-…`) : chacun se reconnecte une fois.
- **CI et vérifications** : ajouter `@estin/pfe-web` aux commandes,
  `pnpm nx run-many -t lint test build -p @estin/pfe-backend @estin/pfe-frontend @estin/pfe-web`.

### Limites connues de cette version

Voir « Écarts connus » du [README](README.md#écarts-connus) : pas encore de CSP, règles ESLint de
Next.js non appliquées au paquet web (configuration racine de P3), renouvellement des jetons
dédupliqué par processus, PFE absent de la coque et du portail de P3. Le parcours complet dans un
navigateur (Keycloak réel, HTTPS, déconnexion) reste à vérifier sur le banc de test : il est couvert
par les tests unitaires et de routes de l'application web.

### Exemple d'utilisation

Faire tourner PFE sur sa machine (PostgreSQL, Keycloak et maquette du référentiel lancés, voir le
README) :

```bash
pnpm --filter @estin/pfe-backend db:migrate && pnpm --filter @estin/pfe-backend db:seed
CORE_DATA_URL=http://localhost:4011 pnpm nx run @estin/pfe-backend:dev   # http://localhost:3333/api/v1/pfe
pnpm --filter @estin/pfe-web dev                                         # http://localhost:3000, compte etu-0083 / estin-dev
```

Depuis une autre application de la plateforme, mettre un lien vers une page de PFE (chemins dans
[`contracts/pages.json`](contracts/pages.json)) ; sans session, PFE passe par sa page de connexion
puis revient sur la page demandée :

```html
<a href="http://<pfe-web>/pfe/etudiant/sujets">Sujets de PFE</a>
<a href="http://<pfe-web>/pfe/etudiant/pfe">Mon projet de fin d'études</a>
```

Un serveur peut lire l'API PFE avec le jeton P1 de l'utilisateur (audience `estin-api` ; pas de CORS,
donc pas d'appel direct depuis le navigateur d'une autre origine) :

```ts
const response = await fetch(`${process.env.PFE_API_URL}/api/v1/pfe/projects/mine`, {
  headers: { Authorization: `Bearer ${accessToken}` }, // jeton d'accès P1 d'un étudiant
});
const { project } = (await response.json()) as {
  project: { id: number; subject: { ref: string; title: string | null }; complete: boolean } | null;
};
```

L'exemple 0.1.0 ci-dessous (`apiGet` de `@estin/shell-ui` dans une page de la coque) ne s'applique
plus : PFE n'est plus dans la coque.

## 0.1.0 — Première version dans la plateforme (2026-12-17)

Reprise, dans l'espace de travail de la plateforme, de l'application autonome de gestion des PFE
(branche `code`) : mêmes règles métier, identités et rôles de P1, personnes et salles du
référentiel de P2, interface construite avec le design system de P3. Fiche du module :
[README.md](README.md).

### Ce que le module offre, par rôle

- **Étudiant** (`student`) : catalogue des sujets validés (recherche, filtres, places restantes),
  candidatures dans la limite de la campagne et retrait, dossier « Mon PFE » (dépôt du mémoire
  final et du rapport de plagiat, téléchargement des pièces), sa soutenance.
- **Enseignant** et **chef de département** (`teacher`, `department-head`) : proposition et suivi
  de ses sujets (brouillon, soumission, modification demandée, clôture), candidatures reçues
  (acceptation = affectation, refus), étudiants encadrés et autorisation de soutenance, ses jurys
  et le rapport du président du jury.
- **Scolarité** (`administration`) : paramètres de la campagne (calendrier, règles, plages de
  soutenance, salles ouvertes, éligibilité des jurés, avis), vérification des sujets (contrôles
  automatiques, validation, demande de modifications, refus motivé), état et export des
  affectations, suivi des dossiers et rappels, programmation des soutenances sans conflit de salle
  ni de jury (vérification avant enregistrement), rapport et archivage, journal des opérations
  et indicateurs (exports CSV, Excel, PDF).
- **Tous** : tableau de bord selon le rôle, compteurs du menu, avis.

### API

- 64 opérations sous `/api/v1/pfe`, décrites dans [`contracts/openapi.yaml`](contracts/openapi.yaml)
  (contrat 0.2.0) avec leurs rôles (`x-roles`) ; seule `GET /api/v1/pfe/health` est publique.
  Matrice routes × rôles générée dans le README.
- Erreurs au format commun `{ code, message, detail }` ; codes propres au module :
  `PFE_CAMPAIGN_CLOSED` (409), `PFE_SUBJECT_NOT_EDITABLE` (409), `PFE_SUBJECT_LIMIT_REACHED`
  (422), `PFE_APPLICATION_LIMIT_REACHED` (422), `PFE_ALREADY_ASSIGNED` (409),
  `PFE_SCHEDULE_CONFLICT` (409), `PFE_DOCUMENT_TYPE_INVALID` (422), `PFE_NOT_IN_SCOPE` (403).
- Listes paginées `{ data, pagination }` (`page`, `pageSize`), comme le référentiel.
- Personnes et salles renvoyées avec leur nom lu chez P2 (`null` si inconnues ou si le référentiel
  ne répond pas).

### Pages

23 pages sous `/pfe`, listées dans [`contracts/pages.json`](contracts/pages.json) : accueil et
avis (tous les rôles), 4 pages étudiant (`/pfe/etudiant/…`), 8 pages enseignant
(`/pfe/enseignant/…`), 9 pages scolarité (`/pfe/administration/…`).

### Modèle de données

Schéma PostgreSQL `pfe`, 13 tables (migration `20261217000739_init`) : `campagnes`,
`plages_soutenance`, `sujets`, `candidatures`, `affectations`, `documents`, `soutenances`,
`jury_membres`, `jury_eligibilites`, `salles_disponibilite`, `reglages_notification`,
`notifications`, `journal` (ajout seul). Aucune table de personnes ni de salles : uniquement les
identifiants du référentiel (`etu-…`, `ens-…`, `sal-…`, `pro-…`, `adm-…`). Pièces déposées dans un
dossier local (`storage/`) en attendant un stockage de fichiers de la plateforme.

### Écarts connus

Voir la section « Écarts connus » du [README](README.md#écarts-connus) (comportements non repris,
avis à la scolarité, noms indisponibles, téléchargements sans jeton…) et les demandes du module
dans [`docs/coordination/interfaces.md`](../../docs/coordination/interfaces.md).

### Exemple d'utilisation (autre module)

Les autres modules n'importent pas les paquets `@estin/pfe-*` (frontières Nx) : ils passent par un
lien vers une page du module ou par l'API, avec le jeton de l'utilisateur.

```tsx
'use client';
import { apiGet } from '@estin/shell-ui';

// Lien vers une page du module (chemins : modules/pfe/contracts/pages.json)
<a href="/pfe/etudiant/pfe">Mon projet de fin d'études</a>;

// Lecture d'une route du module depuis une page (rôle student) : dossier de l'étudiant connecté
const { project } = await apiGet<{
  project: { id: number; subject: { ref: string; title: string | null }; complete: boolean } | null;
}>('/api/v1/pfe/projects/mine');
if (project && !project.complete) {
  // proposer le lien /pfe/etudiant/pfe pour compléter le dossier
}
```
