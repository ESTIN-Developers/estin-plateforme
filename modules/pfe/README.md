# PFE (module `pfe`)

- **Identifiant** : `pfe` (dossier `modules/pfe/`, API `/api/v1/pfe/…`, pages `/pfe/…`)
- **Équipe** : PFE (`@estin-plateforme/pfe` dans `.github/CODEOWNERS`)
- **Nature** : **application autonome**, en deux paquets : l'API `@estin/pfe-backend` (NestJS, port
  3333) et l'application web `@estin/pfe-web` (Next.js, port 3000), qui affiche les pages de
  `@estin/pfe-frontend` au design d'origine (« Sceau »). PFE n'est plus affiché par la coque de P3.
- **Ce que PFE prend à la plateforme** : P1 pour la connexion (Keycloak, realm `estin`, client
  `estin-shell`, guard `@estin/identity-auth`), P2 pour les personnes et les salles (API du
  référentiel, types `@estin/core-data-contracts`), et de P3 seulement ses bibliothèques serveur
  `@estin/shell-nest` (préfixe `/api/v1`, filtre d'erreurs, `X-Request-Id`) et `@estin/shell-errors`
  (format d'erreur commun). Ni la coque, ni le design system `@estin/shell-ui`.
- **Préfixe d'API** : `/api/v1/pfe`
- **Schéma PostgreSQL** : `pfe` (13 tables, aucun autre schéma lu ni écrit)
- **Version** : 0.2.2 (2026-12-18), voir [NOTES-DE-VERSION.md](NOTES-DE-VERSION.md) (contrat d'API :
  0.2.2, ajouts compatibles `AssignmentRow.cancellationBlocker` et `StudentDashboard.canApply`)

Gestion des projets de fin d'études, de la proposition des sujets à l'archivage du dossier : les
enseignants proposent des sujets, la scolarité les valide, les étudiants candidatent, l'encadrant
choisit ses étudiants, le dossier se complète (autorisation, mémoire, rapport de plagiat), la
scolarité programme la soutenance sans conflit, le président du jury dépose le rapport et la
scolarité archive le dossier.

Reprise de l'application autonome de la branche `code` (`apps/api`, `apps/web`) : mêmes règles
métier, même design. En 0.1.0, le module avait été créé depuis le gabarit de P3 (`pnpm
module:creer`) et s'affichait dans sa coque ; depuis 0.2.0 (décision du 2026-12-17), PFE est de
nouveau une application autonome, au design d'origine.

## Contenu

| Dossier | Paquet | Rôle |
|---|---|---|
| `contracts/openapi.yaml` | — | Contrat de l'API (64 opérations, rôles dans `x-roles`) ; `backend/src/contract.spec.ts` vérifie qu'il décrit exactement les routes servies, avec les mêmes rôles |
| `contracts/pages.json` | — | Liste unique des 23 pages ; lue par les tests du manifeste (frontend) et des liens des avis (backend) |
| `backend/` | `@estin/pfe-backend` | API PFE : module NestJS `PfeModule` et application autonome (`src/main.ts`) |
| `frontend/` | `@estin/pfe-frontend` | Manifeste `pfeModule`, pages React, kit d'interface `src/ui/` et feuille de style `src/ui/sceau.css` |
| `web/` | `@estin/pfe-web` | Application web Next.js : cadre d'origine, connexion P1, relais de l'API ; affiche les pages sous `/pfe` |
| `tools/routes-matrix.mjs` | — | Génère la matrice routes × rôles de ce README depuis le contrat (voir plus bas) |
| `docs/` | — | Documents de l'ancienne application, gardés pour mémoire : `ancien-README.md`, `conception/` (diagrammes, SQL), `design-system/` (Sceau, prototype : référence du design de `web/`), `AGENTS.md`. Ils décrivent l'ancienne application (connexion par mot de passe, e-mails…), pas l'application actuelle |

Backend (`backend/`) :

| Dossier | Contenu |
|---|---|
| `src/main.ts`, `src/app/` | Application autonome : `PfeAppModule` (guard de P1 `IdentityAuthModule`, routes `/api/v1/identity/health` et `/me`, `PfeModule`), `configureApp` de `@estin/shell-nest`, port `PFE_API_PORT` ; `scripts/dev.mjs` pour `dev` |
| `src/campaigns/` | Campagne en cours : calendrier, règles, plages de soutenance |
| `src/subjects/` | Sujets : proposition, vérification par la scolarité, catalogue, historique, éligibilité |
| `src/applications/` | Candidatures : dépôt, retrait, acceptation (affectation), refus |
| `src/assignments/` | Affectations : état, contrôles, annulation, export PDF et Excel |
| `src/projects/` | Dossiers et pièces déposées (`projects`, `documents`) |
| `src/defenses/` | Soutenances : planning, disponibilités, programmation, rapport, archivage |
| `src/juries/` | Jurys de l'enseignant, éligibilité des enseignants |
| `src/rooms-availability/` | Salles du référentiel ouvertes ou non aux soutenances |
| `src/dashboard/` | Tableaux de bord par rôle, compteurs du menu, export Excel |
| `src/activity-log/` | Journal des opérations (ajout seul) et export CSV |
| `src/notifications/` | Avis, réglages des avis, liens vers les pages (`notification-links.ts`) |
| `src/referentiel/` | Client de l'API du noyau (P2) : noms des personnes, salles ; ne lève jamais |
| `src/storage/` | Stockage local des pièces (PDF) |
| `src/database/` | `PfePrismaService`, URL de la base |
| `src/common/` | Validation (422), codes `PFE_…`, verrous, dates, CSV, XLSX |
| `src/testing/` | Application de test, faux référentiel, base jetable, comptes de test de P1 |
| `prisma/` | Schéma, migrations, jeu de démonstration (`seed.ts`, `seed-data.ts`) |

Frontend (`frontend/src/`) :

| Dossier | Contenu |
|---|---|
| `pages/home/` | Accueil : tableau de bord et liens selon le rôle |
| `pages/notifications/` | Avis (tous les rôles) |
| `pages/student/` | Pages de l'étudiant (`/pfe/etudiant/…`) |
| `pages/teacher/` | Pages de l'enseignant et du chef de département (`/pfe/enseignant/…`) |
| `pages/administration/` | Pages de la scolarité (`/pfe/administration/…`) |
| `components/` | Composants partagés (fiches, tableaux, formulaires de rapport) |
| `ui/` | Kit d'interface au design d'origine (exporté en `@estin/pfe-frontend/ui`) : `Alert` (focalisable avec une `ref`), `Button` (reprend le focus à la fin d'un chargement), `DataTable`, `PageHeader`, `TextField`, `Ref` et `keepRefs` (cote ou identifiant d'un seul tenant, appliqués d'office par le tableau, les messages, l'en-tête et les champs), client d'API (`apiGet`, `apiSend`, `apiRequest`, `ApiClientError`, renvoi vers la connexion sur un 401), manifeste des pages (`defineModule`, `matchModulePage`, `pageAllows` ; rôles obligatoires par page, `ANY_ROLE` pour l'accueil et les avis). Même API que les éléments du design system de P3 qu'il remplace |
| `ui/sceau.css` | Feuille de style d'origine (jetons `--pfe-bleu`, `--ink`…, classes `btn`, `page-head`, `banner`, `app-header`, `app-nav`…), exportée en `@estin/pfe-frontend/sceau.css` et importée une fois par `web/` |
| `api.ts`, `paths.ts`, `file-transfer.ts` | Appels de l'API du module, chemins des pages, dépôts et téléchargements de fichiers |
| `submit-focus.ts` | Focus après un envoi : `useErrorFocus` (premier champ invalide, sinon le message de l'API), `useFocusWhen` (confirmation) |

Application web (`web/src/`) :

| Dossier | Contenu |
|---|---|
| `app/` | Routes Next : `/` (vers `/pfe`, ou `/connexion` sans session), `/connexion`, `/acces-refuse`, `/pfe/[[...path]]` (pages du manifeste `pfeModule`, 404 sinon), `/auth/login`, `/auth/callback`, `/auth/logout`, relais `/api/v1/[...path]` |
| `auth/` | Connexion P1 : PKCE, chiffrement des cookies, session et renouvellement, échanges avec Keycloak, configuration et contrôles de démarrage |
| `api/` | Relais `/api/v1/…` vers l'API PFE, avec le jeton de la session |
| `frame/` | Cadre d'origine (« Espace ») : en-tête, menu par rôle avec compteurs, lien « Avis », menu du compte |
| `proxy.ts` | Pages `/pfe…` : sans session, renvoi vers `/connexion?returnTo=…` ; jeton bientôt échu, renouvelé |

## Démarrer en local

Depuis la racine du dépôt (Node 24.15, pnpm 12.16.1), après `pnpm install
--config.strict-dep-builds=false` (scripts d'installation de Prisma, voir
[`interfaces.md`](../../docs/coordination/interfaces.md)) :

```bash
# 1. PostgreSQL (base estin, schéma pfe) et Keycloak avec le realm estin de P1 : services postgres et
#    keycloak du Docker Compose de P3 (émetteur http://localhost:8080/realms/estin). Tout PostgreSQL
#    joignable par PFE_DATABASE_URL et tout Keycloak qui a importé
#    platform/identity/keycloak/import/realm-estin-dev.json conviennent aussi.
docker compose -f platform/shell/infra/docker-compose.yml up -d postgres keycloak

# 2. Référentiel de P2 (noms des personnes, salles) : maquette « données », port 4011
node platform/core-data/mock/server.mjs

# 3. Base du module : migrations, puis jeu de démonstration (sans effet si une campagne existe)
pnpm --filter @estin/pfe-backend db:migrate
pnpm --filter @estin/pfe-backend db:seed

# 4. API sur http://localhost:3333/api/v1/pfe (recompile et redémarre à chaque modification).
#    Une fois d'abord : compiler les paquets du socle et le client Prisma (pnpm nx run
#    @estin/pfe-backend:dev fait les deux d'un coup).
pnpm nx run @estin/pfe-backend:build
CORE_DATA_URL=http://localhost:4011 pnpm --filter @estin/pfe-backend dev

# 5. Application web sur http://localhost:3000
pnpm --filter @estin/pfe-web dev
```

Se connecter avec un compte de test de P1 (mot de passe `estin-dev`,
[comptes-de-test.md](../../platform/identity/docs/comptes-de-test.md)) : `etu-0083` (étudiant),
`ens-0010` (encadrant), `ens-0009` (chef du département IA), `adm-0001` (scolarité) ; `tst-0001`
(sans rôle) arrive sur « Accès refusé ». Dans le jeu de démonstration, les personnes qui se
connectent sont ces comptes de P1 ; les autres candidatures et affectations portent sur des
étudiants fictifs de 3CS du référentiel de P2 (`etu-0084` en attente sur PFE-2027-001/002, `etu-0091`
affectée à PFE-2027-002 avec un dossier vide). `etu-0001` (1CP) et `etu-0055` (1CS) n'ont aucune
donnée PFE : le PFE est réservé aux étudiants de dernière année.

- **Ports** : l'application web écoute sur 3000 (fixé dans ses scripts : le client `estin-shell` de
  P1 n'accepte les retours que vers `http://localhost:3000/*` et `http://localhost:8000/*`), l'API
  sur `PFE_API_PORT` (3333). Ne pas lancer en même temps `pnpm dev` à la racine : il démarre aussi
  la coque de P3 (`@estin/shell-api`, `@estin/shell-web`) sur les mêmes ports.
- **`CORE_DATA_URL`** vaut par défaut la maquette Prism de P2 (4010, profil `referentiel` du Docker
  Compose) ; avec la maquette « données » (étape 2), poser `http://localhost:4011` comme ci-dessus.
  Préférer la maquette « données » : Prism renvoie la même fiche d'exemple (`etu-0083`, 3CS) pour
  tout identifiant, si bien que tout étudiant y paraît « de dernière année ».
- **Construction et démarrage « production »** : `pnpm nx run-many -t build -p @estin/pfe-backend
  @estin/pfe-web`, puis `pnpm --filter @estin/pfe-backend start` et `pnpm --filter @estin/pfe-web
  start`. `next start` tourne en mode production : `PFE_WEB_SESSION_SECRET` et `PFE_WEB_ORIGIN` sont
  alors exigés (pour un essai sur la machine, `PFE_WEB_ORIGIN=http://localhost:3000` est admis avec
  un avertissement).

### Variables d'environnement

API (`@estin/pfe-backend`) ; les variables `IDENTITY_*` sont lues par `@estin/identity-auth` (P1) :

| Variable | Rôle | Par défaut |
|---|---|---|
| `PFE_API_PORT` | Port de l'API | `3333` |
| `PFE_DATABASE_URL` | Base PostgreSQL du module (schéma `pfe`) | `postgresql://estin:estin-dev@localhost:5432/estin?schema=pfe` |
| `CORE_DATA_URL` | API du référentiel (P2), sans le préfixe `/api/v1/core-data` | `http://localhost:4010` (maquette Prism de P2) |
| `PFE_STORAGE_DIR` | Dossier des pièces déposées | `modules/pfe/backend/storage/` |
| `PFE_TIMEZONE` | Fuseau des dates limites et des créneaux | `Africa/Algiers` |
| `IDENTITY_ISSUER_URL` | Émetteur attendu des jetons (claim `iss`) | `http://localhost:8080/realms/estin` ; **obligatoire** si `NODE_ENV=production` |
| `IDENTITY_AUDIENCE` | Audience attendue (claim `aud`) | `estin-api` |
| `IDENTITY_JWKS_URL` | Clés publiques de Keycloak | `<émetteur>/protocol/openid-connect/certs` |
| `IDENTITY_CLOCK_TOLERANCE_SECONDS` | Tolérance d'horloge sur `exp` et `nbf` | `30` |

Application web (`@estin/pfe-web`), lues à chaque requête (rien n'est figé par `next build`) :

| Variable | Rôle | Par défaut |
|---|---|---|
| `PFE_API_URL` | API PFE vue par le serveur web (relais, compteurs du menu) | `http://localhost:3333` |
| `IDENTITY_ISSUER_URL` | Émetteur Keycloak vu par le navigateur (page de connexion, déconnexion) | `http://localhost:8080/realms/estin` |
| `IDENTITY_INTERNAL_URL` | Le même, vu par le serveur web (échange du code, renouvellement, révocation) | valeur de `IDENTITY_ISSUER_URL` |
| `PFE_WEB_ORIGIN` | Adresse publique de l'application, origine seule (`https://hôte[:port]`) : adresses de retour données à Keycloak, contrôle `Origin` des écritures, cookies `Secure` et `__Host-` | origine de la requête ; **obligatoire en production**, en `https://` (`http://localhost` ou `http://127.0.0.1` admis avec un avertissement) |
| `PFE_WEB_SESSION_SECRET` | Secret de chiffrement des cookies de session, au moins 32 caractères (`openssl rand -base64 48`) | secret de développement public, signalé au démarrage ; **obligatoire en production** |

Le client Keycloak (`estin-shell`, client public de P1) est fixé dans le code
(`web/src/auth/config.ts`). Si `IDENTITY_INTERNAL_URL` diffère de l'émetteur, Keycloak doit fixer
son adresse publique (`KC_HOSTNAME`, comme le Docker Compose de P3) pour que le claim `iss` reste
celui qu'attend l'API.

### Sécurité de l'application web

- **Connexion** : code d'autorisation + PKCE S256 (client public `estin-shell`), `state` et `nonce`
  vérifiés, `iss` de la réponse vérifié s'il est donné (RFC 9207) ; le jeton d'identité doit être
  destiné à `estin-shell` (`aud` ou `azp`) et non échu. Aucun champ mot de passe dans l'application :
  le mot de passe ne se tape que chez Keycloak.
- **Jetons côté serveur seulement** : jetons d'accès, de rafraîchissement et d'identité gardés dans
  des cookies `httpOnly`, `SameSite=Lax`, chiffrés (AES-256-GCM, clé dérivée de
  `PFE_WEB_SESSION_SECRET`), découpés en morceaux `pfe_session.0`, `.1`… ; le JavaScript des pages
  n'en voit aucun. En HTTPS : `Secure` et préfixe `__Host-` (`__Host-pfe_session.N`,
  `__Host-pfe_login`). Jeton d'accès renouvelé moins de 60 s avant son échéance (par le proxy pour
  les pages, par le relais pour l'API) ; des renouvellements simultanés du même jeton ne font qu'un
  appel à Keycloak (dans un même processus).
- **Relais `/api/v1/…`** : ajoute `Authorization: Bearer <jeton>` ; ne relaie ni les cookies ni un
  `Authorization` venu du navigateur ; corps en flux dans les deux sens (dépôts de 50 Mo, exports avec
  leur `Content-Disposition`) ; API injoignable → `503 SERVICE_UNAVAILABLE` au format commun.
- **Garde des écritures** (relais et `/auth/logout`) : une méthode autre que `GET`/`HEAD`/`OPTIONS`
  venue d'un autre site est refusée (`403 AUTH_FORBIDDEN`) : `Sec-Fetch-Site` doit valoir
  `same-origin` ou `none`, ou, sans cet en-tête, `Origin` doit être l'origine de l'application
  (`Origin: null` refusé). Une requête sans aucun des deux (outil hors navigateur) passe : l'API
  exige de toute façon le jeton.
- **Déconnexion** (`POST /auth/logout` seulement) : session close chez Keycloak (jeton de
  rafraîchissement, 3 s au plus), cookies effacés, puis déconnexion du navigateur chez Keycloak et
  retour sur `/connexion`. Session échue en cours de route (401 `AUTH_TOKEN_*`) : la page renvoie
  vers `/connexion?returnTo=<page>` ; `returnTo` n'accepte que des chemins `/pfe…` de l'application.
  Pour la mise en page (session absente au rendu), le proxy pose sur chaque page `/pfe` qu'il
  laisse passer l'en-tête `x-pfe-requested-path` (toujours réécrit, jamais repris du navigateur),
  validé comme `returnTo`.
- **En-têtes** : `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`, pas d'en-tête `X-Powered-By`. Pas encore de
  politique CSP (voir « Écarts connus »).
- **En production** (`NODE_ENV=production`) : l'application web refuse de démarrer sans
  `PFE_WEB_SESSION_SECRET` (au moins 32 caractères) ou sans `PFE_WEB_ORIGIN` en `https://` (origine
  canonique : minuscules, sans port par défaut, sans chemin) ; l'API refuse de démarrer sans
  `IDENTITY_ISSUER_URL`. L'adresse réelle de l'application doit être déclarée dans le client
  Keycloak par P1 (demande dans `interfaces.md`) ; servir l'application en HTTPS derrière le relais.

### Lier PFE depuis une autre application

Les autres équipes n'importent pas les paquets `@estin/pfe-*` (frontières Nx). Elles mettent un
lien vers une page de l'application web, par exemple `http://<pfe-web>/pfe/etudiant/sujets` (chemins
dans [`contracts/pages.json`](contracts/pages.json)) : sans session, PFE passe par sa page de
connexion puis revient sur la page demandée. Un serveur peut aussi appeler l'API PFE avec le jeton P1
de l'utilisateur (`Authorization: Bearer …`, audience `estin-api`) ; l'API n'active pas CORS, elle
n'est donc pas appelable directement depuis le navigateur d'une autre origine.

## Routes et rôles

Source de vérité : [`contracts/openapi.yaml`](contracts/openapi.yaml). La matrice ci-dessous est
**générée** depuis le champ `x-roles` du contrat ; ne pas la modifier à la main :

```bash
node modules/pfe/tools/routes-matrix.mjs --write   # régénère la section après un changement du contrat
node modules/pfe/tools/routes-matrix.mjs --check   # échoue si la section n'est plus à jour
```

Le contrôle tourne aussi dans les tests du backend (`backend/src/readme.spec.ts`, cible `test`) :
un contrat modifié sans régénérer la matrice fait échouer `pnpm verifier`. Le YAML est lu avec le
paquet `yaml`, déjà dépendance de développement de `@estin/pfe-backend` (aucune dépendance nouvelle).

Rôles de l'ancienne application : `ETUDIANT` → `student` ; `ENSEIGNANT` → `teacher` et
`department-head` ; `ADMIN` → `administration`. Les routes « mes … » (`mine`) lisent l'identité dans
le jeton ; la portée (soi, son dossier, ses sujets, ses jurys) est vérifiée dans le service.

<!-- matrice-routes:debut (générée par tools/routes-matrix.mjs, ne pas modifier à la main) -->

64 opérations (dont 1 publique), dans l’ordre de `contracts/openapi.yaml`.

| Méthode | Chemin | operationId | student | teacher | department-head | administration |
|---|---|---|---|---|---|---|
| `GET` | `/api/v1/pfe/health` | `getHealth` | public | public | public | public |
| `GET` | `/api/v1/pfe/campaigns/current` | `getCurrentCampaign` | oui | oui | oui | oui |
| `PUT` | `/api/v1/pfe/campaigns/current` | `updateCurrentCampaign` | — | — | — | oui |
| `GET` | `/api/v1/pfe/campaigns/{campaignId}/defense-slots` | `listDefenseSlots` | — | — | — | oui |
| `POST` | `/api/v1/pfe/campaigns/{campaignId}/defense-slots` | `createDefenseSlot` | — | — | — | oui |
| `DELETE` | `/api/v1/pfe/campaigns/{campaignId}/defense-slots/{slotId}` | `deleteDefenseSlot` | — | — | — | oui |
| `GET` | `/api/v1/pfe/subjects` | `listSubjectsForReview` | — | — | — | oui |
| `POST` | `/api/v1/pfe/subjects` | `createSubject` | — | oui | oui | — |
| `GET` | `/api/v1/pfe/subjects/catalog` | `listCatalogSubjects` | oui | oui | oui | oui |
| `GET` | `/api/v1/pfe/subjects/catalog/domains` | `listCatalogDomains` | oui | oui | oui | oui |
| `GET` | `/api/v1/pfe/subjects/mine` | `listMySubjects` | — | oui | oui | — |
| `GET` | `/api/v1/pfe/subjects/{ref}` | `getSubject` | oui | oui | oui | oui |
| `PATCH` | `/api/v1/pfe/subjects/{ref}` | `updateSubject` | — | oui | oui | — |
| `DELETE` | `/api/v1/pfe/subjects/{ref}` | `deleteSubject` | — | oui | oui | — |
| `GET` | `/api/v1/pfe/subjects/{ref}/checks` | `listSubjectChecks` | — | — | — | oui |
| `GET` | `/api/v1/pfe/subjects/{ref}/history` | `listSubjectHistory` | — | oui | oui | oui |
| `GET` | `/api/v1/pfe/subjects/{ref}/eligibility` | `getSubjectEligibility` | oui | — | — | — |
| `POST` | `/api/v1/pfe/subjects/{ref}/submission` | `submitSubject` | — | oui | oui | — |
| `POST` | `/api/v1/pfe/subjects/{ref}/review` | `startSubjectReview` | — | — | — | oui |
| `POST` | `/api/v1/pfe/subjects/{ref}/validation` | `validateSubject` | — | — | — | oui |
| `POST` | `/api/v1/pfe/subjects/{ref}/change-request` | `requestSubjectChanges` | — | — | — | oui |
| `POST` | `/api/v1/pfe/subjects/{ref}/rejection` | `rejectSubject` | — | — | — | oui |
| `POST` | `/api/v1/pfe/subjects/{ref}/closure` | `closeSubject` | — | oui | oui | oui |
| `POST` | `/api/v1/pfe/applications` | `createApplication` | oui | — | — | — |
| `GET` | `/api/v1/pfe/applications/mine` | `listMyApplications` | oui | — | — | — |
| `GET` | `/api/v1/pfe/applications/received` | `listReceivedApplications` | — | oui | oui | — |
| `POST` | `/api/v1/pfe/applications/{applicationId}/withdrawal` | `withdrawApplication` | oui | — | — | — |
| `POST` | `/api/v1/pfe/applications/{applicationId}/acceptance` | `acceptApplication` | — | oui | oui | — |
| `POST` | `/api/v1/pfe/applications/{applicationId}/rejection` | `rejectApplication` | — | oui | oui | — |
| `GET` | `/api/v1/pfe/assignments` | `listAssignments` | — | — | — | oui |
| `GET` | `/api/v1/pfe/assignments/checks` | `listAssignmentChecks` | — | — | — | oui |
| `GET` | `/api/v1/pfe/assignments/export` | `exportAssignments` | — | — | — | oui |
| `POST` | `/api/v1/pfe/assignments/{assignmentId}/cancellation` | `cancelAssignment` | — | — | — | oui |
| `GET` | `/api/v1/pfe/projects` | `listProjects` | — | — | — | oui |
| `GET` | `/api/v1/pfe/projects/mine` | `getMyProject` | oui | — | — | — |
| `GET` | `/api/v1/pfe/projects/supervised` | `listSupervisedProjects` | — | oui | oui | — |
| `GET` | `/api/v1/pfe/projects/{projectId}` | `getProject` | oui | oui | oui | oui |
| `POST` | `/api/v1/pfe/projects/{projectId}/documents` | `uploadProjectDocument` | oui | oui | oui | — |
| `POST` | `/api/v1/pfe/projects/{projectId}/reminder` | `sendProjectReminder` | — | — | — | oui |
| `GET` | `/api/v1/pfe/documents/{documentId}/file` | `downloadDocument` | oui | oui | oui | oui |
| `GET` | `/api/v1/pfe/defenses` | `listDefenses` | — | — | — | oui |
| `POST` | `/api/v1/pfe/defenses` | `scheduleDefense` | — | — | — | oui |
| `GET` | `/api/v1/pfe/defenses/availability` | `getDefenseAvailability` | — | — | — | oui |
| `POST` | `/api/v1/pfe/defenses/verification` | `verifyDefenseSchedule` | — | — | — | oui |
| `GET` | `/api/v1/pfe/defenses/{ref}` | `getDefense` | oui | oui | oui | oui |
| `PATCH` | `/api/v1/pfe/defenses/{ref}` | `rescheduleDefense` | — | — | — | oui |
| `POST` | `/api/v1/pfe/defenses/{ref}/cancellation` | `cancelDefense` | — | — | — | oui |
| `POST` | `/api/v1/pfe/defenses/{ref}/report` | `uploadDefenseReport` | — | oui | oui | oui |
| `POST` | `/api/v1/pfe/defenses/{ref}/archive` | `archiveDefense` | — | — | — | oui |
| `GET` | `/api/v1/pfe/juries/mine` | `listMyJuries` | — | oui | oui | — |
| `GET` | `/api/v1/pfe/juries/eligibility` | `listJuryEligibility` | — | — | — | oui |
| `PUT` | `/api/v1/pfe/juries/eligibility/{teacherId}` | `setJuryEligibility` | — | — | — | oui |
| `GET` | `/api/v1/pfe/rooms-availability` | `listRoomsAvailability` | — | — | — | oui |
| `PUT` | `/api/v1/pfe/rooms-availability/{roomId}` | `setRoomAvailability` | — | — | — | oui |
| `GET` | `/api/v1/pfe/dashboard` | `getDashboard` | oui | oui | oui | oui |
| `GET` | `/api/v1/pfe/dashboard/counters` | `getDashboardCounters` | oui | oui | oui | oui |
| `GET` | `/api/v1/pfe/dashboard/export` | `exportDashboard` | — | — | — | oui |
| `GET` | `/api/v1/pfe/activity-log` | `listActivityLog` | — | — | — | oui |
| `GET` | `/api/v1/pfe/activity-log/export` | `exportActivityLog` | — | — | — | oui |
| `GET` | `/api/v1/pfe/notifications` | `listNotifications` | oui | oui | oui | oui |
| `POST` | `/api/v1/pfe/notifications/read` | `markAllNotificationsRead` | oui | oui | oui | oui |
| `POST` | `/api/v1/pfe/notifications/{notificationId}/read` | `markNotificationRead` | oui | oui | oui | oui |
| `GET` | `/api/v1/pfe/notifications/settings` | `getNotificationSettings` | — | — | — | oui |
| `PUT` | `/api/v1/pfe/notifications/settings` | `updateNotificationSettings` | — | — | — | oui |

<!-- matrice-routes:fin -->

## Pages

Les 23 pages de [`contracts/pages.json`](contracts/pages.json), sous `/pfe`, servies par
l'application web (`web/`). Le menu de gauche et l'accueil ne proposent que les liens de l'espace de
l'utilisateur (le rôle le plus élevé : scolarité, puis enseignant ou chef de département, puis
étudiant). Chaque page déclare ses rôles dans le manifeste (`roles`, colonne ci-dessous ; un seul
suffit) : ouverte avec un autre rôle, elle n'est pas rendue (aucune donnée chargée, aucune action)
et l'application affiche « Vous n'avez pas accès à cette page » dans l'espace de la personne, avec
« Revenir à mon espace ». L'API vérifie de toute façon chaque appel. Sans session, une page renvoie
vers `/connexion?returnTo=<la page>` et y revient après la connexion ; un compte sans rôle PFE
arrive sur `/acces-refuse`.

| Page | Titre | Rôle qui la voit |
|---|---|---|
| `/pfe` | Projets de fin d'études (accueil, tableau de bord) | tous |
| `/pfe/avis` | Avis | tous |
| `/pfe/etudiant/sujets` | Sujets de PFE (catalogue) | student |
| `/pfe/etudiant/sujets/:ref` | Sujet de PFE (fiche, candidature) | student |
| `/pfe/etudiant/candidatures` | Mes candidatures | student |
| `/pfe/etudiant/pfe` | Mon PFE (dossier, dépôts, soutenance) | student |
| `/pfe/enseignant/sujets` | Mes sujets | teacher, department-head |
| `/pfe/enseignant/sujets/nouveau` | Proposer un sujet | teacher, department-head |
| `/pfe/enseignant/sujets/:ref` | Mon sujet (modification, soumission, clôture) | teacher, department-head |
| `/pfe/enseignant/candidatures` | Candidatures reçues | teacher, department-head |
| `/pfe/enseignant/encadres` | Étudiants encadrés | teacher, department-head |
| `/pfe/enseignant/encadres/:id` | Dossier encadré (autorisation de soutenance) | teacher, department-head |
| `/pfe/enseignant/jurys` | Mes jurys | teacher, department-head |
| `/pfe/enseignant/jurys/:ref` | Soutenance (rapport du président du jury) | teacher, department-head |
| `/pfe/administration/sujets` | Sujets proposés | administration |
| `/pfe/administration/sujets/:ref` | Examen du sujet (contrôles, décision) | administration |
| `/pfe/administration/affectations` | État des affectations (exports) | administration |
| `/pfe/administration/dossiers` | Suivi des dossiers (rappels) | administration |
| `/pfe/administration/soutenances` | Planning des soutenances | administration |
| `/pfe/administration/soutenances/:ref` | Soutenance (déplacement, annulation, rapport, archivage) | administration |
| `/pfe/administration/soutenances/programmer/:id` | Programmer une soutenance | administration |
| `/pfe/administration/journal` | Journal des opérations | administration |
| `/pfe/administration/parametres` | Paramètres de la campagne (calendrier, plages, salles, jurys, avis) | administration |

## Droits par rôle

- **`student`** (étudiant) : consulte la campagne, le catalogue des sujets validés et leurs fiches,
  vérifie s'il peut candidater ; candidate (dans la limite de la campagne, et seulement s'il est
  **étudiant de dernière année** : niveau 3CS, inscrit, année universitaire en cours selon P2 ;
  référentiel injoignable → `503`) et retire une candidature en attente ; suit **son** dossier, y dépose le mémoire final et le rapport de plagiat (après
  l'autorisation de l'encadrant) et télécharge ses pièces ; voit **sa** soutenance.
- **`teacher`** et **`department-head`** (mêmes droits dans le module ; un chef de département
  reçoit l'union de ses rôles, sans doublon) : propose ses sujets (brouillon ou soumission, dans le
  quota de la campagne), modifie un brouillon ou un sujet à modifier, supprime un brouillon, clôt un
  sujet ; accepte (l'étudiant est affecté) ou refuse les candidatures reçues sur **ses** sujets ;
  suit les dossiers des étudiants qu'il encadre et y dépose l'autorisation de soutenance ; voit les
  soutenances où il siège et, président du jury, dépose le rapport.
- **`administration`** (scolarité) : règle la campagne (calendrier, règles, plages de soutenance,
  salles ouvertes, éligibilité des jurés, événements qui donnent lieu à un avis) ; vérifie les
  sujets (prise en charge, validation, demande de modifications, refus motivé, clôture) ; suit et
  exporte les affectations, annule une affectation tant qu'aucune pièce n'est déposée ; suit les
  dossiers et relance les pièces manquantes ; programme, déplace et annule les soutenances, dépose
  un rapport, archive un dossier ; consulte et exporte le journal et les indicateurs.
- **Tous les rôles** : tableau de bord, compteurs du menu, avis (lecture, marquer comme lus).
- **Public** : la seule sonde `GET /api/v1/pfe/health`.

Hors de sa portée (dossier d'un autre étudiant, sujet d'un autre enseignant…), une route répond
`403 PFE_NOT_IN_SCOPE` ou `404 RESOURCE_NOT_FOUND`, jamais les données ; un rôle absent de `x-roles`
reçoit `403 AUTH_FORBIDDEN` (guard de P1).

### Contrôles de saisie

- **Caractères de contrôle** (U+0000–U+001F, U+007F) refusés dans tout texte et tout paramètre de
  recherche : `422 VALIDATION_FAILED` sur le champ. Tabulations et retours à la ligne ne sont admis
  que dans les textes longs (description, problématique, compétences, conditions, motifs, message
  de candidature, observations, remarques), saisis dans des zones de texte multilignes.
- **Cotes impossibles** dans l'adresse (`PFE-…`, `S-…` hors `[A-Za-z0-9._-]`) : `404`, sans requête.
- **Calendrier de la campagne** dans l'ordre : fin des propositions ≤ publication des sujets ≤
  ouverture des candidatures < clôture ; sinon `422` sur le champ fautif.
- **Plages de soutenance** : pas de date passée (fuseau `PFE_TIMEZONE`), `422`.
- **Avant la publication des sujets**, un étudiant reçoit `404` sur la fiche **et** sur
  l'éligibilité d'un sujet ; le retrait d'une candidature avant l'ouverture explique que les
  candidatures ne sont pas encore ouvertes.
- **Rapport de soutenance** : déposable dès le début de la soutenance ; il compte dans « Rapports
  à déposer » du président dès ce moment.

### Ordre des verrous

Toute transaction qui prend plusieurs de ces verrous les prend dans cet ordre (évite les
interblocages PostgreSQL `40P01`) :

1. la ligne du sujet (`SELECT … FOR UPDATE`) ;
2. le verrou consultatif de l'étudiant, `(1001, hashtext('etu-…'))` : ses candidatures et son affectation ;
3. la ligne de l'affectation (le dossier) ;
4. le verrou consultatif du planning des soutenances, `(2002, 0)` : une programmation ou un
   déplacement à la fois, conflits de salle et de jury revérifiés sous ce verrou ; l'ouverture et
   la suppression d'une plage de soutenance le prennent aussi (seul).

Le verrou `(1002, hashtext('ens-…'))` (quota de propositions d'un enseignant) est pris seul.
Code : `backend/src/common/locks.ts`.

## Commandes

Depuis la racine du dépôt (Node 24.15, pnpm 12.16.1) :

```bash
# Lint, tests sans base et build des trois paquets (ce que vérifie la CI)
pnpm nx run-many -t lint test build -p @estin/pfe-backend @estin/pfe-frontend @estin/pfe-web

# Tests sans base de données, par paquet
pnpm nx run @estin/pfe-backend:test
pnpm nx run @estin/pfe-frontend:test
pnpm nx run @estin/pfe-web:test

# API et application web : voir « Démarrer en local »
pnpm nx run @estin/pfe-backend:dev      # compile les paquets du socle, puis tsc --watch + node --watch
pnpm --filter @estin/pfe-web dev        # next dev, port 3000

# Tests sur PostgreSQL (*.db.spec.ts) : chaque fichier crée une base jetable pfe_test_… sur le
# serveur de PFE_DATABASE_URL, y applique les migrations et la supprime ; la base visée n'est pas modifiée
PFE_DATABASE_URL='postgresql://estin:estin-dev@localhost:5432/estin?schema=pfe' \
  pnpm nx run @estin/pfe-backend:test:db

# Client Prisma (src/generated/prisma, ignoré par git) : aussi lancé par pnpm install (postinstall)
# et avant build, test et test:db
pnpm nx run @estin/pfe-backend:prisma:generate
pnpm --filter @estin/pfe-backend prisma:validate

# Base de développement : migrations (prisma migrate dev), puis jeu de démonstration
# (campagne 2026-2027, comptes de test de P1 : un dossier complet et sa soutenance programmée, ses
# 3 pièces PDF fictives rangées dans PFE_STORAGE_DIR, et un dossier vide à compléter ; sans effet
# si une campagne existe déjà)
pnpm --filter @estin/pfe-backend db:migrate
pnpm --filter @estin/pfe-backend db:seed

# Matrice routes × rôles de ce README
node modules/pfe/tools/routes-matrix.mjs --check
```

Sans `PFE_DATABASE_URL`, la base visée est celle du Docker Compose de P3
(`postgresql://estin:estin-dev@localhost:5432/estin?schema=pfe`) :
`docker compose -f platform/shell/infra/docker-compose.yml up -d postgres`. `db:migrate` crée la
base si elle n'existe pas. Variables d'environnement : voir « Démarrer en local ».

Les tests de l'API démarrent `PfeModule` (et l'application autonome `PfeAppModule`) avec le guard de
P1 et l'émetteur de test de `@estin/identity-auth` ; ceux de l'application web simulent Keycloak et
l'API (aucun réseau).

## Données

- **Identifiants texte seulement** (40 caractères au plus) : étudiants `etu-…`, enseignants
  `ens-…`, salles `sal-…`, promotions `pro-…`, scolarité `adm-…`. Noms et salles sont lus à
  l'affichage via l'API du noyau (P2), par lots de 100 (`?ids=`) ; une personne inconnue ou un
  référentiel injoignable donne son identifiant avec des noms `null`, jamais une erreur 500.
- **Aucun nom, aucun e-mail** ni autre donnée personnelle copié dans le schéma `pfe`.
- **Données fictives uniquement** (loi 18-07) : le jeu de démonstration et les tests ne citent que
  les comptes de test de P1 (`backend/src/testing/p1-test-accounts.ts`), des étudiants fictifs de
  3CS du référentiel de P2 (`platform/core-data/data/students.json`) et des salles du référentiel.
- **Pièces déposées** : PDF dont la signature est vérifiée (`%PDF-` au début, `%%EOF` dans le
  dernier Ko ; pas d'antivirus, voir « Écarts connus »), rangés dans le dossier local `storage/`
  (`modules/pfe/backend/storage/`, ignoré par git) sous un nom généré `<année>/<uuid>.pdf` ; le nom
  du fichier envoyé n'est pas conservé ; chaque dépôt crée une version. À sauvegarder avec la base.
- **Journal** en ajout seul : un déclencheur PostgreSQL (`journal_ajout_seul`) refuse modification
  et suppression.

## Écarts connus

Par rapport à l'ancienne application (branche `code`) :

- **Non repris** (relèvent de la plateforme ou de la mise en production) : connexion par mot de
  passe dans l'application (elle se fait chez Keycloak, P1), connexion Google, réinitialisation du mot de passe, interface en anglais, analyse
  antivirus ClamAV (le crochet `scanFile` existe mais ne fait rien), envoi d'e-mails, déploiement en
  production, onglets « Comptes » et « Courriel » des paramètres.
- **Avis à « toute la scolarité »** (sujet soumis, dossier complet, rapport déposé) : non envoyés,
  le module ne peut pas lister les personnes `adm-…` (demande à P1/P2) ; la scolarité voit ces
  éléments dans ses listes. Les réglages « Sujet à vérifier » et « Dossier complet » restent sans
  effet ; l'avis de suivi du rapport ne va qu'à l'encadrant.
- **Auteurs `adm-…`** (journal, historique) : affichés par leur seul identifiant, P2 n'expose pas
  le personnel administratif.
- **Jurys** : `JuryEligibility` (notre contrat) ne porte pas de noms ; la section des jurys des
  paramètres appelle `getDefenseAvailability()` uniquement pour obtenir les noms des enseignants.
  Un enseignant qui n'est plus en activité y apparaît comme « — » suivi de son identifiant.
- **Étudiants d'une année antérieure** : `GET /students?ids=` de P2 se limite par défaut à l'année
  universitaire en cours, si bien que ces étudiants peuvent s'afficher par leur seul identifiant
  (demande à P2).
- **Rapports à déposer d'une campagne terminée** : le tableau de bord de l'enseignant compte les
  soutenances dont il préside le jury et qui attendent leur rapport, toutes campagnes confondues ;
  « Mes jurys » ne liste que la campagne en cours. Pour une campagne terminée, ouvrir la soutenance
  par sa cote (formulaire en bas de « Mes jurys ») ; la scolarité peut aussi déposer le rapport.
- **Clôture d'une campagne** : ses règles n'existent pas encore, faute de route pour ouvrir une
  nouvelle campagne. À trancher avant le premier passage à la campagne suivante : une seule
  affectation par étudiant toutes campagnes confondues (`affectations.student_id` unique),
  candidatures en attente comptées sur toutes les campagnes (limite par étudiant), retrait d'une
  candidature possible seulement si sa propre campagne est ouverte aux candidatures.
- **Pages de la scolarité** : pas de compteur par onglet.

Application web et déploiement :

- **Page d'un autre espace : statut 200** : le refus est affiché dans l'application (« Vous n'avez
  pas accès à cette page », aucune donnée ni action), mais la réponse HTTP est `200`, pas `403` :
  `forbidden()` de Next demande `experimental.authInterrupts` dans `next.config.ts`.
- **Test du proxy lié à Next 16.4.6** : `web/src/proxy.spec.ts` reproduit la fusion des cookies
  posés par le proxy (`mergeMiddlewareCookies`, interne de Next) et lit `splitCookiesString` dans
  les internes de Next ; il rougit, avec un message explicite, si Next les déplace ou les change. À
  revoir à chaque montée de version de Next.
- **Pas encore de politique de sécurité du contenu (CSP)** (règle R45) : les scripts en ligne de
  Next.js demandent des nonces par requête, travail à part. Les autres en-têtes de sécurité sont
  posés (voir « Sécurité de l'application web »).
- **Règles ESLint de Next.js non appliquées à `@estin/pfe-web`** : la configuration ESLint racine
  (propriété de P3) ne les active que pour `platform/shell/web/**`. Le lint racine (frontières Nx,
  React hooks, TypeScript) s'applique et passe.
- **Renouvellement des jetons dédupliqué par processus** : avec plusieurs instances de l'application
  web, ou pour une requête partie avec l'ancien jeton juste après un renouvellement, Keycloak peut
  recevoir deux fois le même jeton de rafraîchissement. Sans effet tant que le realm n'active pas la
  rotation stricte (`revokeRefreshToken`, absente du realm de développement) ; si P1 l'active, il
  faudra un court délai de grâce (résultat du renouvellement gardé quelques secondes).
- **PFE n'apparaît plus dans la coque ni dans le portail de P3** : la coque ne sert plus `/pfe`, et
  son portail affiche la tuile « PFE » comme « Bientôt » (catalogue de P3,
  `platform/shell/web/src/portail/catalogue.ts`). On accède à PFE par l'adresse de son application
  web.
- **Adresse de déploiement** : le client `estin-shell` de P1 n'accepte les retours que vers
  `http://localhost:3000/*` et `http://localhost:8000/*` ; l'adresse réelle de l'application doit y
  être déclarée par P1, ou un client dédié créé (demande dans `interfaces.md`).
- **Installation de production seule** : `reflect-metadata`, `@nestjs/core` et
  `@nestjs/platform-express` ne sont que des dépendances de pair ou de développement de
  `@estin/pfe-backend` (héritage du module hébergé). Dans l'espace de travail elles sont résolues ;
  une installation `--prod` (`pnpm deploy --prod`, image Docker) les omettrait. Laissé en l'état
  pour ne pas recréer une seconde variante de `@nestjs/core` (demande à P3 dans `interfaces.md`).
