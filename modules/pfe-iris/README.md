# PFE IRIS (module `pfe-iris`)

- **Identifiant** : `pfe-iris` (dossier `modules/pfe-iris/`, API `/api/v1/pfe-iris/…`, pages `/pfe-iris/…`)
- **Équipe** : `@ESTIN-Developers/amira-hamidi-s-team`
- **Référent de domaine** : _à compléter_
- **Schéma PostgreSQL** : `pfe_iris`
- **Préfixes** : variables d'environnement `PFE_IRIS_` (sauf `CORE_DATA_URL`), codes d'erreur `PFE_IRIS_`

Créé depuis le gabarit de P3 (`pnpm module:creer`). Guide :
[platform/shell/docs/guide-integration-module.md](../../platform/shell/docs/guide-integration-module.md).

## Contenu

| Dossier | Paquet | Rôle |
|---|---|---|
| `contracts/openapi.yaml` | — | Contrat complet de l'API (avec `x-roles`, écrit **avant** le code) |
| `backend/` | `@estin/pfe-iris-backend` | Module NestJS, importé par l'application hôte |
| `frontend/` | `@estin/pfe-iris-frontend` | Pages React, affichées par la coque |

## Périmètre et écarts assumés

| Sujet | Traitement dans `pfe-iris` |
|---|---|
| US-01 connexion & espaces de rôle | Fournis par P1 et la coque (aucune page de connexion dans le module) |
| US-02 comptes et rôles | Fournis par P1 sur `/administration/comptes` |
| US-03 association compte ↔ fiche | Fournie par P1/P2 via `person_id` |
| US-31 salles | Lecture seule depuis le référentiel P2 (`CORE_DATA_URL`) ; ce module gère créneaux, éligibilité jury et indisponibilités |
| Barre latérale, en-tête, polices, couleurs | Propriété de `@estin/shell-ui` (jetons `--ds-*`) ; pas de CSS global |
| Stockage PDF & notifications | Stockage local versionné (10 Mo max, PDF seul, partageable avec encadrant/jury) et table `pfe_iris.notifications` dédiée (en attente d'une API compatible rôle/partage jury côté P2) |
| Conflits horaires (US-34) | Vérifiés uniquement sur les réservations de `pfe_iris` (pas d'API emploi du temps disponible) |

## Règles de gestion clés (dont « à valider »)

- **`department-head`** : mêmes droits que `teacher` dans ce module.
- **Erreurs d'accès** : mauvais rôle = `403 AUTH_FORBIDDEN` ; objet hors portée = `404`.
- **Sujets** : `PFE_IRIS_MAX_SUBJECTS=3` (avertissement sous 2, à valider) ; modification par l'enseignant uniquement en `draft` ou `to_revise` ; clôture par `administration` uniquement ; `capacity` nullable.
- **Candidatures** : `PFE_IRIS_MAX_APPLICATIONS=3` (`pending` + `accepted`) ; le retrait permet de recandidater (unicité partielle sur `pending`/`accepted`).
- **Affectations** : lors de la création depuis une candidature `accepted`, les autres `pending` passent à `withdrawn` ; les autres `accepted` restent `accepted` mais ne peuvent plus être affectées.
- **Documents de dossier** : lisibles par étudiant, encadrant, membres du jury et `administration` ; remplacement autorisé jusqu'à la programmation de soutenance et rouvert si elle est annulée.
- **Jury & éligibilité** : enseignants non éligibles par défaut tant que `administration` ne les active pas ; l'encadrant peut siéger (à valider).
- **Soutenances** : statut `cancelled` autorisé depuis `scheduled` uniquement ; unicité partielle sur `assignment_id` (`status != 'cancelled'`) ; rapport PDF déposables dès que l'heure de début est passée depuis `scheduled` ou `held`, versions conservées, lecture réservée à `administration` et au président du jury, sans champ note.
- **Anomalies (US-23)** : candidature `accepted` alors qu'affecté ailleurs, affectation sur sujet clôturé, capacité dépassée, étudiant inactif.
- **Étudiants concernés** : `PFE_IRIS_STUDENT_LEVEL=3CS` (à valider).

## Routes et rôles

Tenir cette matrice à jour avec `contracts/openapi.yaml` (voir `platform/identity/docs/routes-passerelle.md`).

| Méthode et chemin | Rôles | Description |
|---|---|---|
| `GET /api/v1/pfe-iris/health` | public | Sonde de santé |
| `GET /api/v1/pfe-iris/subjects` | student, teacher, department-head, administration | Liste filtrée par portée |
| `POST /api/v1/pfe-iris/subjects` | teacher, department-head | Créer un brouillon |
| `GET /api/v1/pfe-iris/subjects/{id}` | student, teacher, department-head, administration | Consulter un sujet |
| `PUT /api/v1/pfe-iris/subjects/{id}` | teacher, department-head | Modifier (`draft`/`to_revise`) |
| `POST /api/v1/pfe-iris/subjects/{id}/submission` | teacher, department-head | Soumettre |
| `POST /api/v1/pfe-iris/subjects/{id}/review` | administration | Passer en examen |
| `POST /api/v1/pfe-iris/subjects/{id}/decision` | administration | Valider / réviser / rejeter |
| `POST /api/v1/pfe-iris/subjects/{id}/closure` | administration | Clôturer |
| `GET /api/v1/pfe-iris/subjects/{id}/history` | teacher, department-head, administration | Historique des décisions |
| `GET /api/v1/pfe-iris/applications` | student, teacher, department-head, administration | Lister les candidatures |
| `POST /api/v1/pfe-iris/subjects/{id}/applications` | student | Candidater |
| `POST /api/v1/pfe-iris/applications/{id}/withdrawal` | student | Retirer |
| `POST /api/v1/pfe-iris/applications/{id}/decision` | teacher, department-head | Accepter / refuser |
| `GET /api/v1/pfe-iris/assignments` | student, teacher, department-head, administration | Lister les affectations |
| `POST /api/v1/pfe-iris/assignments` | teacher, department-head | Affecter depuis `accepted` |
| `POST /api/v1/pfe-iris/assignments/{id}/cancellation` | administration | Annuler avec motif |
| `GET /api/v1/pfe-iris/dossiers` | student, teacher, department-head, administration | Lister les dossiers |
| `GET /api/v1/pfe-iris/dossiers/{id}` | student, teacher, department-head, administration | Détail et complétude |
| `POST /api/v1/pfe-iris/dossiers/{id}/documents` | student, teacher, department-head | Déposer un PDF (`type` en multipart) |
| `GET /api/v1/pfe-iris/dossiers/{id}/history` | administration | Historique des dépôts |
| `GET /api/v1/pfe-iris/document-versions/{versionId}/content` | student, teacher, department-head, administration | Télécharger un PDF de dossier |
| `GET, POST /api/v1/pfe-iris/time-slots` ; `PUT …/{id}` | administration | Créneaux de soutenance |
| `GET, POST /api/v1/pfe-iris/teacher-eligibilities` ; `PUT …/{teacherId}` | administration | Éligibilité jury |
| `GET, POST /api/v1/pfe-iris/teacher-unavailabilities` ; `PUT …/{id}` | administration | Indisponibilités |
| `GET, POST /api/v1/pfe-iris/defenses` ; `GET, PUT …/{id}` | read: all; write: administration | Soutenances |
| `POST /api/v1/pfe-iris/defenses/checks` | administration | Vérifier prérequis et conflits |
| `POST /api/v1/pfe-iris/defenses/{id}/completion` | administration | Marquer tenue (`held`) |
| `POST /api/v1/pfe-iris/defenses/{id}/cancellation` | administration | Annuler (`cancelled`) |
| `POST /api/v1/pfe-iris/defenses/{id}/archive` | administration | Archiver |
| `GET, POST /api/v1/pfe-iris/defenses/{id}/reports` | teacher, department-head, administration | Versions du rapport (président/admin) |
| `GET /api/v1/pfe-iris/defense-reports/{versionId}/content` | teacher, department-head, administration | Télécharger le rapport (président/admin) |
| `GET /api/v1/pfe-iris/unassigned-students` | administration | Étudiants non affectés |
| `GET /api/v1/pfe-iris/students/{studentId}/summary` | administration | Synthèse et anomalies |
| `GET /api/v1/pfe-iris/exports/{reportType}` | administration | Export XLSX/PDF |
| `GET /api/v1/pfe-iris/dashboards/me` | student, teacher, department-head, administration | Tableau de bord par rôle |
| `GET /api/v1/pfe-iris/notifications` | student, teacher, department-head, administration | Liste des notifications |
| `PATCH /api/v1/pfe-iris/notifications/{id}/read` | student, teacher, department-head, administration | Marquer lue (idempotent) |

## Traçabilité des user stories (Phase 2)

> Hors périmètre (fournies par P1/P2/P3) : **US-01** (connexion/espaces de rôle), **US-02** (comptes/rôles sur `/administration/comptes`), **US-03** (association compte ↔ `person_id`), CRUD salles de **US-31** (lecture seule via `CORE_DATA_URL`).

| Story | Priorité | API / Pages | Tests nommés |
|---|---|---|---|
| US-04 (proposer et soumettre 2–3 sujets) | Must | `POST /subjects`, `POST /subjects/{id}/submission`, `sujets/nouveau` | `subjects.spec.ts` (« normalise un corps valide… »), `subjects.db.spec.ts` (« permet à un enseignant… », « applique le quota PFE_IRIS_MAX_SUBJECTS… »), `subject-form.spec.tsx` |
| US-05 (corriger et resoumettre `to_revise`) | Must | `PUT /subjects/{id}`, `POST /subjects/{id}/submission`, `sujets/:id/modifier` | `subjects.db.spec.ts` (« applique la portée 404… », « soumet un brouillon… resoumission après to_revise »), `subject-form.spec.tsx` (« affiche le bandeau de retour administratif ») |
| US-06 (consulter, filtrer et rechercher les sujets) | Must | `GET /subjects`, `GET /subjects/{id}`, `GET /subjects/{id}/history`, `sujets`, `sujets/:id` | `subjects.db.spec.ts` (« filtre par recherche q… », « autorise un chef de département… »), `subject-list-page.spec.tsx` |
| US-07 (valider un sujet pour publication) | Must | `POST /subjects/{id}/decision`, `sujets/:id` | `subjects.db.spec.ts` (« couvre le cycle complet… »), `subject-detail-page.spec.tsx` |
| US-08 (refuser un sujet avec motif obligatoire) | Must | `POST /subjects/{id}/decision`, `sujets/:id` | `subjects.spec.ts` (« valide les décisions administratives… »), `subjects.db.spec.ts` (« exige un motif pour un refus… »), `subject-detail-page.spec.tsx` |
| US-09 (demander des modifications avec observations) | Should | `POST /subjects/{id}/decision`, `sujets/:id`, `sujets/:id/modifier` | `subjects.db.spec.ts` (« couvre le cycle complet… »), `subject-form.spec.tsx`, `subject-detail-page.spec.tsx` |
| US-10 (cycle de vie `draft` → `closed` et transitions) | Should | `POST /subjects/{id}/review`, `POST /subjects/{id}/closure`, `GET /subjects/{id}/history` | `subjects.db.spec.ts` (« couvre le cycle complet… », « refuse toute transition incompatible… »), `contract.spec.ts` (9 routes Subjects + `/health`) |

## Traçabilité des user stories (Phase 3)

| Story | Priorité | API / Pages | Tests nommés |
|---|---|---|---|
| US-11 (catalogue des sujets validés) | Must | `GET /subjects`, `sujets` | `subjects.db.spec.ts` (« applique la portée 404… »), `subject-list-page.spec.tsx` |
| US-12 (rechercher par titre, domaine, techno, encadrant) | Should | `GET /subjects?q=…`, `sujets` | `subjects.db.spec.ts` (« filtre par recherche q… »), `subject-list-page.spec.tsx` |
| US-13 (détail et compétences requises) | Must | `GET /subjects/{id}`, `sujets/:id` | `subject-detail-page.spec.tsx` |
| US-14 (candidater selon quota et règles) | Must | `POST /subjects/{id}/applications`, `sujets/:id` | `applications.db.spec.ts` (« permet de candidater… », « applique le quota PFE_IRIS_MAX_APPLICATIONS… »), `applications-page.spec.tsx` |
| US-15 (motivation de candidature) | Could | `POST /subjects/{id}/applications`, `ApplyDialog` | `applications.spec.ts` (« valide la motivation… »), `applications-page.spec.tsx` (note : requise 10..1000 car. selon `openapi.yaml`) |
| US-16 (suivre et retirer ses candidatures) | Must | `GET /applications`, `POST /applications/{id}/withdrawal`, `candidatures` | `applications.db.spec.ts` (« permet de candidater… retrait… »), `applications-page.spec.tsx` |
| US-17 (consulter et filtrer les candidatures reçues) | Must | `GET /applications`, `candidatures` | `applications.db.spec.ts` (« filtre les candidatures par rôle… »), `applications-page.spec.tsx` |
| US-18 (accepter ou refuser une candidature) | Must | `POST /applications/{id}/decision`, `candidatures` | `applications.spec.ts`, `applications.db.spec.ts` (« décisions atomiques »), `applications-page.spec.tsx` |
| US-19 (affecter depuis une candidature acceptée) | Must | `POST /assignments`, `affectations` | `assignments.db.spec.ts` (« affecte depuis une candidature acceptée… »), `assignments-page.spec.tsx` |
| US-20 (étudiants affectés et places restantes) | Should | `GET /subjects/{id}`, `POST /assignments`, `sujets`, `sujets/:id`, `affectations` | `assignments.db.spec.ts` (« respecte la capacité bloquante… capacity null »), `assignments-page.spec.tsx` |
| US-21 (vue consolidée et annulation admin) | Must | `GET /assignments`, `POST /assignments/{id}/cancellation`, `affectations` | `assignments.db.spec.ts` (« permet à l’administration d’annuler… »), `assignments-page.spec.tsx`, `contract.spec.ts` (16 routes métier + `/health`) |

## Traçabilité des user stories (Phase 4)

| Story | Priorité | API / Pages | Tests nommés |
|---|---|---|---|
| US-25 (autorisation de soutenance par l'encadrant) | Must | `POST /dossiers/{id}/documents`, `autorisations`, `dossiers/:id` | `dossiers.db.spec.ts` (« dépose les 3 documents… »), `dossiers-page.spec.tsx` |
| US-26 (mémoire final par l'étudiant) | Must | `POST /dossiers/{id}/documents`, `dossiers/:id` | `dossiers.db.spec.ts` (« dépose les 3 documents… »), `storage.service.spec.ts` |
| US-27 (rapport de plagiat par l'étudiant) | Must | `POST /dossiers/{id}/documents`, `dossiers/:id` | `dossiers.db.spec.ts` (« dépose les 3 documents… complétude ») |
| US-28 (complétude des 3 pièces) | Must | `GET /dossiers`, `GET /dossiers/{id}`, `dossiers`, `dossiers/:id` | `dossiers.db.spec.ts` (« complete=false / true »), `dossiers-page.spec.tsx` |
| US-29 (téléchargement sécurisé par portée/jury) | Must | `GET /document-versions/{versionId}/content` | `dossiers.db.spec.ts` (« streaming PDF et droits », « lecture jury ») |
| US-30 (historique des dépôts et remplacements) | Should | `GET /dossiers/{id}/history`, `dossiers/:id` | `dossiers.db.spec.ts` (« numérote les remplacements… », « rouvre après annulation… historique admin »), `dossiers-page.spec.tsx`, `contract.spec.ts` (21 routes métier + `/health`) |

## Traçabilité des user stories (Phase 5)

| Story | Priorité | API / Pages | Tests nommés |
|---|---|---|---|
| US-31 (créneaux, éligibilité jury, indisponibilités) | Must | `time-slots`, `teacher-eligibilities`, `teacher-unavailabilities`, `planification` | `planning.spec.ts`, `planning.db.spec.ts`, `defenses-page.spec.tsx` |
| US-32 (programmer une soutenance) | Must | `POST /defenses`, `PUT /defenses/{id}`, `soutenances/programmer/:id` | `defenses.spec.ts`, `defenses.db.spec.ts` (« programme… », « annule… reprogrammer ») |
| US-33 (jury de 3 éligibles/disponibles + 1 président) | Must | `POST /defenses`, `POST /defenses/checks` | `defenses.spec.ts` (« refuse jury incomplet… »), `defenses.db.spec.ts` (« PFE_IRIS_NOT_ELIGIBLE ») |
| US-34 (vérifier les conflits salle/jury/étudiant/encadrant) | Must | `POST /defenses/checks`, `POST /defenses` | `defenses.db.spec.ts` (« détecte les conflits… indisponibilité ») |
| US-35 (bloquer si les 3 documents ne sont pas présents) | Must | `POST /defenses/checks`, `POST /defenses` | `defenses.db.spec.ts` (« PFE_IRIS_INCOMPLETE_DOSSIER ») |
| US-36 (consulter les infos de soutenance par portée) | Should | `GET /defenses`, `GET /defenses/{id}`, `soutenances`, `soutenances/:id` | `defenses.db.spec.ts` (« Portée de lecture »), `defenses-page.spec.tsx` |
| US-37 (dépôt rapport PDF par président ou admin) | Must | `POST /defenses/{id}/reports`, `soutenances/:id` | `defenses.db.spec.ts` (« dépôt et téléchargement du rapport PDF ») |
| US-38 (métadonnées auteur/date du rapport) | Should | `GET /defenses/{id}/reports`, `GET /defense-reports/{versionId}/content` | `defenses.db.spec.ts` (« Consultation/téléchargement réservés »), `defenses-page.spec.tsx` |
| US-39 (statut `scheduled` → `held` → `report_submitted`, annulation, archivage) | Must | `completion`, `cancellation`, `archive`, `soutenances/:id` | `defenses.db.spec.ts` (« cycle complet jusqu’à archivage »), `contract.spec.ts` (41 routes métier + `/health`) |

## Traçabilité des user stories (Phase 6)

| Story | Priorité | API / Pages | Tests nommés |
|---|---|---|---|
| US-22 (étudiants non affectés en fin de cycle) | Must | `GET /unassigned-students`, `affectations` (onglet admin) | `follow-up.spec.ts`, `follow-up.db.spec.ts` (« liste les étudiants 3CS inscrits non affectés… ») |
| US-23 (anomalies d'affectation) | Should | `GET /students/{studentId}/summary`, `etudiants/:id` | `follow-up.db.spec.ts` (« détecte les 4 anomalies US-23… »), `follow-up.spec.tsx` |
| US-24 (exports affectations XLSX/PDF filtrés, refus si vide) | Should | `GET /exports/assignments?format=xlsx\|pdf`, `affectations` | `exports.spec.ts` (accents français XLSX/PDF), `exports.db.spec.ts` (`404 PFE_IRIS_EMPTY_EXPORT`, filtre `departmentId`) |
| US-40 (tableau de bord par rôle) | Should | `GET /dashboards/me`, `/` (`HomePage`) | `dashboards.db.spec.ts`, `follow-up.spec.tsx` |
| US-41 (exports sujets, dossiers, soutenances XLSX/PDF) | Could | `GET /exports/{reportType}?format=xlsx\|pdf`, `sujets`, `dossiers`, `soutenances` | `exports.db.spec.ts` (« exporte les sujets, dossiers et soutenances en PDF filtré ») |
| Notifications in-app & aide | — | `GET /notifications`, `PATCH /notifications/{id}/read`, `/`, `aide` | `notifications.db.spec.ts` (isolation, idempotence, 6 déclencheurs, résilience panne), `follow-up.spec.tsx`, `contract.spec.ts` (**48/48** opérations) |

## Configuration (variables d'environnement)

| Variable | Défaut | Rôle |
|---|---|---|
| `PFE_IRIS_DATABASE_URL` | `postgresql://estin:estin-dev@localhost:5432/estin?schema=pfe_iris` | Connexion PostgreSQL (schéma `pfe_iris`) |
| `PFE_IRIS_STORAGE_DIR` | `./storage` | Dossier local des PDF versionnés (`/data/pfe-iris` en staging) |
| `PFE_IRIS_MAX_FILE_MB` | `10` | Taille maximale d'un PDF (Mo) |
| `PFE_IRIS_MAX_SUBJECTS` | `3` | Quota annuel maximal de sujets par enseignant (à valider) |
| `PFE_IRIS_MAX_APPLICATIONS` | `3` | Quota annuel de candidatures actives par étudiant (`pending` + `accepted`) |
| `PFE_IRIS_STUDENT_LEVEL` | `3CS` | Niveau considéré comme fin de cycle pour les non-affectés (à valider) |
| `PFE_IRIS_SUPERVISOR_BLOCKING` | `true` | Indisponibilité/conflit de l'encadrant bloquant à la programmation |
| `CORE_DATA_URL` | `http://localhost:4011` | URL de base du référentiel P2 (jeton Bearer relayé) |

## Décisions ouvertes (« à valider »)

| Point | Choix actuel | Référence |
|---|---|---|
| Nombre de sujets par enseignant (2–3) | Blocage à `> 3`, avertissement non bloquant sous `2` | `PFE_IRIS_MAX_SUBJECTS` |
| Niveau des étudiants concernés | `3CS` | `PFE_IRIS_STUDENT_LEVEL` |
| Encadrant membre du jury | Autorisé (aligné sur les maquettes Figma) | US-33 |
| Portée du rôle `department-head` | Mêmes droits que `teacher` dans `pfe-iris` | Décision Phase 0 |
| Note / décision finale sur le rapport de soutenance | Non stockée (PDF versionné uniquement) | US-37 |
| Conflits horaires externes (emploi du temps) | Vérifiés uniquement dans `pfe_iris` (pas d'API EDT) | US-34 |
| Stockage fichiers et notifications P2 | Implémentation locale temporaire (PDF 10 Mo, partage jury, notifications hors département) | `docs/coordination/interfaces.md` |

## Installation et exécution locale (PowerShell)

```powershell
# 1. Démarrer PostgreSQL, Keycloak et Caddy
docker compose -f platform/shell/infra/docker-compose.yml up -d

# 2. Terminal 2 : serveur de maquettes du référentiel P2
node platform/core-data/mock/server.mjs --port 4011

# 3. Terminal 3 : migrations, build, seed fictif idempotent et démarrage
$env:CORE_DATA_URL = "http://localhost:4011"
$env:IDENTITY_SESSION_SECRET = "dev-only-secret-change-me-32-characters"
pnpm --filter @estin/pfe-iris-backend db:migrate
pnpm --filter @estin/pfe-iris-backend build
pnpm --filter @estin/pfe-iris-backend db:seed
pnpm dev
```

Pages : `http://localhost:3000/pfe-iris` — API : `http://localhost:3333/api/v1/pfe-iris`.
Comptes de test : [platform/identity/docs/comptes-de-test.md](../../platform/identity/docs/comptes-de-test.md).
Note : `adm-0001` et les comptes `department-head` (`ens-0001`, `ens-0009`, `ens-0017`) imposent
l'enrôlement TOTP à la première connexion navigateur (P1 A1-08).

## Scénario de vérification navigateur multi-rôles

1. **Étudiant (`etu-0083@estin.dz`)** : consulter `/` (tableau de bord + notifications), rechercher un sujet validé sur `/pfe-iris/sujets`, déposer/consulter un PDF sur `/pfe-iris/dossiers`, vérifier que `/pfe-iris/planification` et `/pfe-iris/etudiants/etu-0083` sont refusés.
2. **Enseignant (`ens-0009@estin.dz`)** : créer un brouillon sur `/pfe-iris/sujets/nouveau`, consulter `/pfe-iris/candidatures` et `/pfe-iris/affectations`, déposer une autorisation sur `/pfe-iris/autorisations`.
3. **Chef de département (`ens-0001@estin.dz`, TOTP)** : vérifier la parité de droits avec `teacher` et l'accès à la soutenance où il est président du jury (`/pfe-iris/soutenances`).
4. **Administration (`adm-0001@estin.dz`, TOTP)** : examiner/décider les sujets, ouvrir les onglets `Étudiants non affectés` et `Sujets sans affectation` sur `/pfe-iris/affectations`, consulter `/pfe-iris/etudiants/etu-0083`, tester un export XLSX et PDF (dont un filtre vide refusé sans fichier), gérer `/pfe-iris/planification` et `/pfe-iris/soutenances`.

## Commandes

```bash
pnpm nx run-many -t lint test build -p @estin/pfe-iris-backend @estin/pfe-iris-frontend
pnpm --filter @estin/pfe-iris-backend test:db
pnpm --filter @estin/pfe-iris-backend db:seed
pnpm dev    # coque sur http://localhost:3000/pfe-iris, API sur http://localhost:3333/api/v1/pfe-iris
```

## Données

Uniquement fictives (loi 18-07). Étudiants, enseignants, promotions et salles : lus via l'API du
noyau (P2), jamais recopiés ; ne stocker que leurs identifiants. Le seed `scripts/seed.mjs` est
100 % idempotent (UUID déterministes) et vérifié par `src/database/seed.db.spec.ts`.
