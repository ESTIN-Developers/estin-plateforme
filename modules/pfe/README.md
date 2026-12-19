# PFE (module `pfe`)

- **Identifiant** : `pfe` (dossier `modules/pfe/`, API `/api/v1/pfe/…`, pages `/pfe/…`)
- **Équipe** : PFE (`@estin-plateforme/pfe` dans `.github/CODEOWNERS`)
- **Nature** : module de la plateforme, affiché par la coque de P3 sous `/pfe` (entrée « PFE » du
  menu) et servi par l'API hôte : `PfeModule` (`@estin/pfe-backend`) et `pfeModule`
  (`@estin/pfe-frontend`). Conforme à l'ADR-0002 (une seule application hôte).
- **Ce que PFE prend à la plateforme** : P1 pour la connexion et les rôles (`@estin/identity-auth`,
  `@estin/identity-web`), P2 pour les personnes et les salles (API du référentiel, types
  `@estin/core-data-contracts`), P3 pour la coque, le design system (`@estin/shell-ui`) et les
  bibliothèques serveur `@estin/shell-nest` et `@estin/shell-errors`.
- **Préfixe d'API** : `/api/v1/pfe`
- **Schéma PostgreSQL** : `pfe` (13 tables, aucun autre schéma lu ni écrit)
- **Version** : 0.3.0 (2026-12-19), voir [NOTES-DE-VERSION.md](NOTES-DE-VERSION.md) (contrat d'API :
  0.2.2, inchangé)

> **Dépend d'une demande à P3** : la coque ne transmet pas encore le jeton de la session aux appels
> `/api/v1/…` des pages. Tant que ce n'est pas fait, les pages s'affichent mais l'API répond
> `401 AUTH_TOKEN_MISSING` (voir [`interfaces.md`](../../docs/coordination/interfaces.md)).

Gestion des projets de fin d'études, de la proposition des sujets à l'archivage du dossier : les
enseignants proposent des sujets, la scolarité les valide, les étudiants candidatent, l'encadrant
choisit ses étudiants, le dossier se complète (autorisation, mémoire, rapport de plagiat), la
scolarité programme la soutenance sans conflit, le président du jury dépose le rapport et la
scolarité archive le dossier.

Reprise de l'ancienne application (`apps/api`, `apps/web`) : mêmes règles métier. La version
autonome au design d'origine (0.2.x) est gardée sur la branche `feature/pfe-module`.

## Contenu

| Dossier | Paquet | Rôle |
|---|---|---|
| `contracts/openapi.yaml` | — | Contrat de l'API (64 opérations, rôles dans `x-roles`) ; `backend/src/contract.spec.ts` vérifie qu'il décrit exactement les routes servies, avec les mêmes rôles |
| `contracts/pages.json` | — | Liste unique des 23 pages ; lue par les tests du manifeste (frontend) et des liens des avis (backend) |
| `backend/` | `@estin/pfe-backend` | API PFE : module NestJS `PfeModule`, branché dans l'API hôte (`platform/shell/api/src/modules.ts`) |
| `frontend/` | `@estin/pfe-frontend` | Manifeste `pfeModule` et pages React, branchés dans la coque (`platform/shell/web/src/modules.ts`) |
| `tools/routes-matrix.mjs` | — | Génère la matrice routes × rôles de ce README depuis le contrat (voir plus bas) |
| `docs/` | — | Documents de l'ancienne application, gardés pour mémoire : `ancien-README.md`, `conception/` (diagrammes, SQL), `design-system/` (Sceau, prototype : ancien design), `AGENTS.md`. Ils décrivent l'ancienne application (connexion par mot de passe, e-mails…), pas l'application actuelle |

Backend (`backend/`) :

| Dossier | Contenu |
|---|---|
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
| `ui/` | Couche mince sur `@estin/shell-ui` : composants de la coque, avec ce qui leur manque encore (focus sur un message, zone de texte, case à cocher, compteur, cote d'un seul tenant) ; rôles obligatoires par page ; renvoi vers la connexion sur un 401 |
| `space/` | Enveloppe de chaque page (`withSpace`) : rôles de la session, navigation de l'espace, refus d'une page d'un autre rôle |
| `api.ts`, `paths.ts`, `file-transfer.ts` | Appels de l'API du module, chemins des pages, dépôts et téléchargements de fichiers |
| `submit-focus.ts` | Focus après un envoi : `useErrorFocus` (premier champ invalide, sinon le message de l'API), `useFocusWhen` (confirmation) |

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

# 4. Coque (http://localhost:3000/pfe) et API hôte (http://localhost:3333/api/v1/pfe)
CORE_DATA_URL=http://localhost:4011 IDENTITY_SESSION_SECRET="$(openssl rand -base64 32)" pnpm dev
```

Se connecter avec un compte de test de P1 (mot de passe `estin-dev`,
[comptes-de-test.md](../../platform/identity/docs/comptes-de-test.md)) : `etu-0083` (étudiant),
`ens-0010` (encadrant), `ens-0009` (chef du département IA), `adm-0001` (scolarité) ; `tst-0001`
(sans rôle) arrive sur « Accès refusé ». Dans le jeu de démonstration, les personnes qui se
connectent sont ces comptes de P1 ; les autres candidatures et affectations portent sur des
étudiants fictifs de 3CS du référentiel de P2 (`etu-0084` en attente sur PFE-2027-001/002, `etu-0091`
affectée à PFE-2027-002 avec un dossier vide). `etu-0001` (1CP) et `etu-0055` (1CS) n'ont aucune
donnée PFE : le PFE est réservé aux étudiants de dernière année.

- **Variables de la coque** (`IDENTITY_SESSION_SECRET`…) : voir
  [A1-auth.md](../../platform/identity/docs/A1-auth.md).
- **`CORE_DATA_URL`** vaut par défaut la maquette Prism de P2 (4010) ; préférer la maquette
  « données » (4011, étape 2) : Prism renvoie la même fiche d'exemple (`etu-0083`, 3CS) pour tout
  identifiant, si bien que tout étudiant y paraît « de dernière année ».

### Variables d'environnement

Lues par le module dans l'API hôte (les variables `IDENTITY_*` sont celles de P1) :

| Variable | Rôle | Par défaut |
|---|---|---|
| `PFE_DATABASE_URL` | Base PostgreSQL du module (schéma `pfe`) | `postgresql://estin:estin-dev@localhost:5432/estin?schema=pfe` |
| `CORE_DATA_URL` | API du référentiel (P2), sans le préfixe `/api/v1/core-data` | `http://localhost:4010` (maquette Prism de P2) |
| `PFE_STORAGE_DIR` | Dossier des pièces déposées | `modules/pfe/backend/storage/` |
| `PFE_TIMEZONE` | Fuseau des dates limites et des créneaux | `Africa/Algiers` |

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

Les 23 pages de [`contracts/pages.json`](contracts/pages.json), affichées par la coque sous `/pfe`.
Au-dessus de chaque page, une navigation donne les pages de l'espace de la personne (rôle le plus
élevé : scolarité, puis enseignant ou chef de département, puis étudiant). Chaque page déclare ses
rôles (`roles`, colonne ci-dessous ; un seul suffit) : ouverte avec un autre rôle, elle n'est pas
rendue et affiche « Vous n'avez pas accès à cette page ». L'API vérifie de toute façon chaque appel.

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
# Lint, tests sans base et build des deux paquets (ce que vérifie la CI)
pnpm nx run-many -t lint test build -p @estin/pfe-backend @estin/pfe-frontend

# Tests sans base de données, par paquet
pnpm nx run @estin/pfe-backend:test
pnpm nx run @estin/pfe-frontend:test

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

Les tests de l'API démarrent `PfeModule` avec le guard de P1 et l'émetteur de test de
`@estin/identity-auth`.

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

Coque et design system :

- **Jeton non transmis par la coque** aux appels `/api/v1/…` des pages (demande à P3, bloquante).
- **Page d'un autre espace : statut 200** : le refus est affiché, mais la réponse HTTP est `200`.
- **Composants absents du design system** : zone de texte, case à cocher et compteur sont rendus par
  `frontend/src/ui/` avec les classes de la coque ; pas d'en-tête de ligne (`<th scope="row">`) ni de
  défilement au clavier dans les tableaux, pas de vue en fiches sur téléphone (demande à P3).
- **Avis non lus** : le nombre est sur l'accueil du module, plus dans l'en-tête (celui de la coque).
- **Installation de production seule** : `reflect-metadata`, `@nestjs/core` et
  `@nestjs/platform-express` ne sont que des dépendances de pair ou de développement de
  `@estin/pfe-backend` (héritage du module hébergé). Dans l'espace de travail elles sont résolues ;
  une installation `--prod` (`pnpm deploy --prod`, image Docker) les omettrait. Laissé en l'état
  pour ne pas recréer une seconde variante de `@nestjs/core` (demande à P3 dans `interfaces.md`).
