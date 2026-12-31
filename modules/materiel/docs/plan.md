# Plan du module `materiel` (LITAN) — phase 0

- **Équipe** : Pokemon · **Product Owner** : Dr. Djenadi
- **Statut** : approuvé le 27/12/2026 avec les propositions D1 à D5, puis réalisé. L'état de chaque
  critère est dans [tracabilite.md](tracabilite.md). Écart avec ce plan : 19 tables au lieu de 18
  (`request_integrations`, pour ajouter une demande livrée à l'inventaire). Le thème Keycloak n'est plus
  demandé à P3 : la cible `dev` de P1 démarre Keycloak avec son thème.
- **Base étudiée** : branche `staging`, commit `daf1584` (26/12/2026)
- **Sources** : code et documents du dépôt ; Livrables Sprint 2 (« S2 ») ; Livrables Sprint 1 (« S1 ») ;
  cahier des charges (« CDC ») ; mission de l'équipe (« Mission »)
- **Ordre de priorité en cas de conflit** : règles du dépôt > S2 > S1 > CDC

## 1. Décisions attendues

Sans autre réponse, un « d'accord » vaut acceptation de la colonne « Proposition ».

| N° | Question | Proposition | Pourquoi |
|---|---|---|---|
| D1 | Codes des états et statuts dans l'API et la base : anglais ou français ? | **Anglais** (`available`, `in_use`, `broken`, `under_maintenance`, `retired`), libellés français dans les fichiers de traduction | CLAUDE.md : identifiants de code en anglais. La Mission les cite en français. |
| D2 | Quel état donner au matériel quand un responsable prend en charge une anomalie ? | Il choisit **« en panne »** (par défaut) ou **« en maintenance »**. À la résolution : « en service » si le matériel a un utilisateur, sinon « disponible » | La Mission dit seulement que l'état est mis à jour. |
| D3 | Journaliser l'ouverture du module ? | **Oui**, action « Accès au module », au plus une par personne toutes les 30 min, distincte d'une connexion | Le CDC demande la journalisation des accès, et le realm n'enregistre pas les connexions (C3). |
| D4 | Un responsable peut-il enregistrer le retour du composant d'un autre membre ? | **Oui**, avec l'auteur du retour conservé | Sinon, l'emprunt d'un membre désactivé reste ouvert pour toujours. |
| D5 | Un responsable peut-il valider sa propre demande ? | **Oui**, tracé dans le journal | S2 ne l'interdit pas, et un laboratoire peut n'avoir qu'un seul responsable. |

## 2. Ce qui a été vérifié en exécutant le dépôt

| Contrôle | Résultat |
|---|---|
| `lint test build` sur les 47 tâches, avant tout ajout | 46 réussies ; la 47e (`@estin/core-data-api:test`) réussit aussi (169 tests) sur une base migrée et peuplée |
| Relance de `@estin/core-data-api:test` sur la même base | **Échoue** : ces tests laissent des données (1 117 étudiants au lieu de 106). Sans rapport avec notre module |
| Générateur `module:creer` | Modifie exactement 4 fichiers hors de `modules/` ; **refuse de s'exécuter si `modules/materiel/` existe** (C9) |
| `format:check` | Échoue sur 42 fichiers, tous générés par Prisma et ignorés par git |
| Premier `next build` | S'est arrêté sur l'avis de sécurité visant Next 16.4.3 ; a réussi à la relance. Demande déjà faite à P3 par PFE |

**Non vérifiable dans l'environnement de travail actuel** (réseau restreint) : images Docker (PostgreSQL,
Keycloak), donc la connexion réelle et la sauvegarde par conteneur ; moteur de migration de Prisma. Un
PostgreSQL 18.6 y tourne sans Docker : les tests sur base sont possibles. Voir §10.

## 3. Conflits et règle appliquée

| N° | Conflit | Règle appliquée |
|---|---|---|
| C1 | S1/S2 : cinq rôles de laboratoire. Plateforme : quatre rôles dans le jeton | Les deux : `@Roles` (quatre rôles) puis guard du module sur `materiel.members`. Le rôle plateforme `administration` ne donne aucun droit de laboratoire |
| C2 | US01/US02, E1, E3 : page de connexion, création de comptes et mots de passe dans notre module | Refusé par le dépôt (ADR-0005, ADR-0006). E1 = connexion de la plateforme ; E3 = écran des **membres du laboratoire** |
| C3 | US01 et E4 : connexions réussies et échouées journalisées. La Mission les laisse à Keycloak | **Critère non couvert aujourd'hui** : `generate-realm.mjs` n'active pas l'enregistrement des événements, et la branche `A1-06-journal-audit` non plus. Demande à P1 (§9) ; US01 sera « partielle » |
| C4 | US01 : « Identifiant ou mot de passe incorrect » ; accueil selon le rôle après connexion | Message de P1 : « Adresse électronique ou mot de passe invalide. » Le Docker Compose de développement ne monte pas le thème `estin` : la page Keycloak s'affiche alors avec le thème par défaut. Après connexion, la coque ouvre `/espace` ; notre tableau de bord est à `/materiel` |
| C5 | S1 : types « nouveau matériel, réapprovisionnement ». S2 : plus « autre » | S2 |
| C6 | S1 : quatre statuts, motif pour toute décision. S2 : « Refusée » en plus, motif obligatoire au refus seulement | S2 ; motif facultatif à la validation |
| C7 | E2 et E12 montrent « Utilisateurs » au responsable ; la matrice le réserve à l'administrateur | Matrice : l'entrée est masquée |
| C8 | « Composants du design system uniquement » et `DataTable` à défilement horizontal, contre E14 : tableaux en cartes | `DataTable` sur ordinateur, liste de cartes locale sous 768 px, avec les jetons `--ds-*`. Même solution pour liste déroulante, zone de texte, case, date, pagination, onglets |
| C9 | Mission : `plan.md` dans `modules/materiel/` avant le générateur, et « passer si le dossier existe » | Le dossier créé par ce plan ne vaut pas module : en phase 1, déplacer `docs/`, lancer le générateur, remettre `docs/` |
| C10 | US17 : le menu se replie sur mobile. Le menu de la coque passe au-dessus du contenu, sans se replier | Notre navigation interne se replie ; celui de la coque appartient à P3 (§9) |
| C11 | US12 : « intervenant », et aucun nom de personne dans nos tables | Un membre (`personId`) **ou** un prestataire externe (nom d'organisme, jamais d'une personne) |
| C12 | US18 (S1) : sauvegarde automatique planifiée. Mission : scripts et mode d'emploi | Script testé et instructions (cron, Planificateur Windows). « Partielle » tant que la planification n'est pas installée sur la machine cible |
| C13 | E12 : bouton « Valider » vert. `Button` n'a pas de variante verte | Variante `primary` |
| C14 | Le guide demande une ligne dans `.github/CODEOWNERS` ; la Mission interdit d'y toucher | Ligne demandée à P3 (§9) |
| C15 | « Ne rien changer au dépôt fourni », et le générateur modifie 4 fichiers de la coque plus le verrou | Tout se fait dans une copie séparée ; votre clone reste intact (§10) |

## 4. Documents du dépôt en retard sur le code

| Document | Ce qu'il dit | Ce que fait le code |
|---|---|---|
| `guide-integration-module.md`, étape 5 | Le guard refuse tout, même un jeton valide | Le guard de P1 est branché dans `platform/shell/api/src/app.module.ts` |
| Même guide, étape 3 | `createModuleTestApp` suffit aux tests | Il garde l'ancien guard fermé : il faut une application de test avec `IdentityAuthModule`, comme PFE |
| README de PFE | La coque ne transmet pas le jeton | Le relais existe : `web/src/app/api/v1/[...path]/route.ts` |
| `A1-auth.md` §3 | Branchement de la coque « demandé à P3 » | Fait |
| `conventions-monorepo.md` §1 | `prisma/` à la racine du module | PFE le place dans `backend/prisma/` : suivi |
| `interfaces.md` (P2) | `?ids=` limité à l'année en cours | Corrigé dans `students.module.ts` |
| `interfaces.md` (P2) | Notifications à la fois livrées et retirées du contrat | Présentes dans le code et le contrat, mais le noyau n'est pas servi par l'API hôte |
| Guide, étape 7 | Partir de `main` | La Mission part de `staging`. `main` a 8 commits de plus (déploiement), et deux ADR portent le numéro 0011 |

ADR-0003, 0004 et 0005 sont au statut « Proposé » ; ils sont suivis car le code les applique.
Le dossier `specs/` n'existe pas : les trois PDF ont été lus depuis les fichiers fournis.

## 5. Lacunes et hypothèses

**Noms des personnes**
- P2 refuse à un étudiant la fiche d'un autre étudiant. `etu-0083` et `etu-0055` verront donc
  l'**identifiant** des autres étudiants, et le nom des enseignants.
- `adm-0001` n'a pas de fiche P2 : son identifiant s'affiche, sauf pour lui-même (nom du jeton).
- `CORE_DATA_URL` vise par défaut la maquette Prism (4010), qui renvoie la **même** fiche pour tout
  identifiant. Le client refuse toute fiche dont l'`id` diffère de celui demandé ; le README
  recommande la maquette de données (4011).
- Un enseignant inactif est omis par P2 par défaut : deuxième appel avec `active=false`.

**Matériel**
- Affecter un matériel disponible : « en service » et mouvement « Affectation ». Retirer
  l'utilisateur : « disponible » et « Retour ». Changer de lieu : « Déplacement ». Deux changements
  donnent deux mouvements.
- L'utilisateur est un membre actif du laboratoire. Un matériel réformé, en panne ou en maintenance ne
  peut pas être affecté. Pas de suppression : « réformé » tient lieu de sortie.
- Catégories, localisations, types et emplacements viennent d'une liste qu'un responsable complète
  depuis le formulaire. Le fournisseur est un texte libre.
- Le QR code contient `MATERIEL_PUBLIC_URL/materiel/equipements/<id>`, avec un identifiant immuable,
  jamais la référence. Avec `localhost`, un téléphone ne peut pas ouvrir l'étiquette : utiliser
  l'adresse réseau du poste, et la même dans `IDENTITY_WEB_BASE_URL` et dans le client Keycloak (P1).

**Composants**
- « Date de sortie » = date du dernier emprunt, automatique ; « date d'entrée » = saisie à l'ajout.
- Retour partiel admis. Une correction de quantité par un responsable crée un mouvement de stock.

**Maintenance**
- Anomalie : `signalée → prise en charge → résolue`. Le signalement seul ne change pas l'état.
- Échéance suivante = date de réalisation + périodicité (en jours). Rappel 7 jours avant, réglable.
- Rappels calculés au démarrage puis chaque heure dans l'API hôte. Une clé unique (plan, échéance)
  empêche les doublons. Si l'API est arrêtée, le rappel part au redémarrage.

**Journal**
- Chaque écriture est journalisée dans la même transaction que l'action. « Action refusée » = refus de
  rôle (403) et refus métier (409) ; une erreur de saisie (422) n'en est pas une.
- Au plus un refus identique par personne et par minute, pour éviter la saturation.
- Un refus prononcé avant notre guard (jeton absent, compte sans rôle plateforme comme `tst-0001`) ne
  nous parvient pas et n'est pas journalisé.
- Journal d'accès technique : une ligne JSON par requête dans la sortie standard, sans paramètres ni
  corps (méthode, route, statut, durée, `personId`, `X-Request-Id`).

**Divers** : dates en base en UTC, affichées `jj/mm/aaaa` au fuseau `Africa/Algiers`.

## 6. Modèle de données (schéma PostgreSQL `materiel`)

Identifiants UUID. Personnes : texte de 40 caractères au plus, sans nom ni adresse.

| Table | Contenu principal | Contraintes notables |
|---|---|---|
| `members` | `person_id` (clé), `role`, `active` | Rôle parmi cinq ; dernier admin actif protégé sous verrou |
| `reference_values` | `kind`, `label` | Unique sans tenir compte de la casse |
| `equipment` | désignation, référence, catégorie, fournisseur, date d'acquisition, localisation, état, utilisateur actuel | Référence unique sans casse ; date non future ; utilisateur ⇒ membre |
| `equipment_movements` | type, utilisateur, lieu avant/après, auteur, date | Ajout seul (déclencheur) |
| `components` | nom, type, quantité, seuil, emplacement, dates d'entrée et de sortie | `quantity >= 0`, `threshold >= 0` |
| `stock_movements` | type, écart, quantité après, auteur, date | Ajout seul |
| `loans` | composant, emprunteur, quantité, quantité rendue, dates | `0 <= rendue <= empruntée` |
| `loan_returns` | emprunt, quantité, auteur, date | Ajout seul |
| `stock_alerts` | composant, ouverture, fermeture | Une seule alerte ouverte par composant (index unique partiel) |
| `requests` | type, désignation, quantité, justification, demandeur, statut, motif, élément créé | `quantity >= 1` ; motif obligatoire si refusée ; un seul ajout au stock par demande |
| `request_events` | statut, auteur, date, motif | Ajout seul |
| `anomalies` | matériel, description, auteur, statut, prise en charge, résolution | |
| `interventions` | matériel, anomalie, type, date, description, intervenant | Membre **ou** organisme (C11) |
| `maintenance_plans` | matériel, titre, échéance, périodicité, délai de rappel, actif | Périodicité ≥ 1 jour |
| `maintenance_completions` | plan, échéance, date de réalisation, auteur | Ajout seul ; unique (plan, échéance) |
| `notifications` | destinataire, type, cible, paramètres, lue le | Clé de dédoublonnage unique |
| `journal_entries` | date, auteur, action, objet, résultat (`success`, `refused`) | Ajout seul (déclencheur) |
| `backup_runs` | date, nom du fichier, taille, empreinte | Écrite par le script après une copie vérifiée |

**Concurrence** : emprunt par mise à jour conditionnelle (`quantity >= n`) dans une transaction ; retour,
décision et changement de statut sous verrou de ligne. Ordre : demande ou emprunt, puis composant ou
matériel, puis alerte.

## 7. Routes et rôles

Préfixe `/api/v1/materiel`. Sauf `health`, chaque route a `x-roles` (les quatre rôles plateforme) et
`x-lab-roles`. Le test du contrat compare les deux au code.
**A** admin · **R** responsable (`team_lead`) · **P** permanent · **S** associé · **I** invité.

| Méthode et chemin | A | R | P | S | I | US |
|---|---|---|---|---|---|---|
| `GET /health` (public) | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| `GET /me` (rôle et droits), `GET /dashboard` | ✓ | ✓ | ✓ | ✓ | ✓ | 01 |
| `GET /members`, `POST /members`, `PATCH /members/{personId}` | ✓ | – | – | – | – | 02 |
| `GET /people/{personId}` (vérifier avant l'ajout) | ✓ | – | – | – | – | 02 |
| `GET /assignable-members` | ✓ | ✓ | – | – | – | 04 |
| `GET /reference-values` | ✓ | ✓ | ✓ | ✓ | ✓ | 04, 05, 08 |
| `POST /reference-values` | ✓ | ✓ | – | – | – | 04, 08 |
| `GET /equipment`, `/equipment/filter-options`, `/equipment/{id}` | ✓ | ✓ | ✓ | ✓ | ✓ | 05 |
| `POST /equipment`, `PATCH /equipment/{id}` | ✓ | ✓ | – | – | – | 04 |
| `GET /equipment/{id}/label` | ✓ | ✓ | – | – | – | 06 |
| `GET /equipment/{id}/movements` | ✓ | ✓ | – | – | – | 07 |
| `GET /components`, `GET /components/{id}` | ✓ | ✓ | ✓ | ✓ | ✓ | 08, 10 |
| `POST /components`, `PATCH /components/{id}`, `GET /components/{id}/stock-movements` | ✓ | ✓ | – | – | – | 08 |
| `POST /loans`, `GET /loans/mine`, `POST /loans/{id}/returns` | ✓ | ✓ | ✓ | – | – | 09 |
| `GET /loans` (tous les emprunts) | ✓ | ✓ | – | – | – | 09 |
| `POST /requests`, `GET /requests/mine`, `GET /requests/{id}` ¹ | ✓ | ✓ | ✓ | ✓ | – | 14, 16 |
| `GET /requests` | ✓ | ✓ | – | – | – | 15 |
| `POST /requests/{id}/validation`, `/refusal`, `/processing`, `/delivery`, `/integration` | ✓ | ✓ | – | – | – | 15, 16 |
| `POST /anomalies`, `GET /anomalies/mine`, `GET /anomalies/{id}` ¹ | ✓ | ✓ | ✓ | ✓ | – | 11 |
| `GET /anomalies`, `POST /anomalies/{id}/handling`, `/resolution` | ✓ | ✓ | – | – | – | 11, 12 |
| `GET /interventions`, `POST /interventions` | ✓ | ✓ | – | – | – | 12 |
| `GET /maintenance-plans`, `POST`, `PATCH /{id}`, `POST /{id}/completion` | ✓ | ✓ | – | – | – | 13 |
| `GET /notifications`, `POST /notifications/read`, `POST /notifications/{id}/read` (les siennes) | ✓ | ✓ | ✓ | ✓ | ✓ | 10, 11, 15 |
| `GET /journal-entries` | ✓ | – | – | – | – | 03 |
| `GET /backups/latest` | ✓ | – | – | – | – | 18 |

¹ Hors administrateur et responsable, uniquement ses propres éléments ; sinon `404`.

**Refus** : non-membre `403 MATERIEL_NOT_A_MEMBER` ; inactif `403 MATERIEL_MEMBERSHIP_INACTIVE` ; rôle
insuffisant `403 MATERIEL_ROLE_FORBIDDEN`. Le rôle est relu en base à chaque appel : un changement
s'applique aussitôt.

## 8. Écrans

| Écran | Page (sous `/materiel`) | Rôles |
|---|---|---|
| E1 | Connexion de la plateforme (`/connexion`) | — |
| E2 | `/` tableau de bord : blocs selon le rôle, avis | tous |
| E3 | `/membres` | A |
| E4 | `/journal`, avec la date de la dernière sauvegarde | A |
| E5 | `/equipements` | tous |
| E6 | `/equipements/nouveau`, `/equipements/:id/modifier` | A, R |
| E7 | `/equipements/:id` : fiche ; étiquette, mouvements et interventions selon le rôle | tous |
| E8 | `/composants`, `/composants/nouveau`, `/composants/:id` | tous ; écriture A, R |
| E9 | `/emprunts` | A, R, P |
| E10 | `/maintenance/signaler`, `/maintenance/anomalies` | A, R, P, S |
| — | `/maintenance`, `/maintenance/preventive` | A, R |
| E11 | `/demandes/nouvelle` | A, R, P, S |
| E12 | `/demandes/a-traiter` | A, R |
| E13 | `/demandes`, `/demandes/:id` | A, R, P, S |
| E14 | Les mêmes pages à 390 px : navigation repliée, cartes | — |

Textes dans `frontend/src/i18n/fr.ts`. Styles locaux en CSS Modules : premier point à valider en phase 1
avec `next build` ; à défaut, styles en ligne comme PFE. L'étiquette s'imprime depuis un cadre isolé.

## 9. Demandes à inscrire dans `docs/coordination/interfaces.md`

| À | Demande | Bloquant ? |
|---|---|---|
| P1 | Enregistrer les connexions réussies et échouées dans le realm, avec une durée de conservation | Pour US01 (4) |
| P1 | Admettre une adresse réseau dans `redirectUris` pour scanner depuis un téléphone | Pour la démonstration du scan |
| P2 | Un nom d'affichage lisible par tout membre, et une fiche pour `adm-…` | Non |
| P3 | Ligne `/modules/materiel/` dans `CODEOWNERS` ; lancer `test:db` en CI | Non |
| P3 | Liste, zone de texte, case, date, pagination, onglets, tableau en cartes ; menu mobile repliable | Non |
| P3 | Staging : migrations du module, `MATERIEL_DATABASE_URL`, `MATERIEL_PUBLIC_URL`, `CORE_DATA_URL` pour l'API hôte | Pour la recette |

## 10. Réalisation et livraison

**Nouvelle dépendance** : `qrcode-generator` 2.0.4 (MIT, sans dépendance), version exacte. Prisma, `pg`,
`tsx` et `yaml` reprennent les versions de PFE, avec `supports-color` 7.2.0 pour ne pas dupliquer NestJS.

**Tests** : comme PFE, `test` tourne sans base (règles, contrat, écrans) et `test:db` sur une base jetable
(un test au moins par route, rôles refusés, concurrence, statuts, migrations sur base vide).

| Phase | Contenu | Preuve attendue |
|---|---|---|
| 1 | Module, contrat, schéma, migrations, jeu de données, guard, membres | Connexion réelle et page protégée |
| 2 | Matériel (US04 à US07) | Recherche, étiquette relue par un décodeur, historique immuable |
| 3 | Composants (US08 à US10) | Emprunts simultanés sans stock négatif, une seule alerte |
| 4 | Demandes (US14 à US16) | Toutes les transitions, seconde décision refusée |
| 5 | Maintenance, journal, tableau de bord, sauvegarde (US03, US11 à US13, US18) | Restauration comparée à l'original |
| 6 | Mobile, accessibilité, sécurité, Playwright, documentation | Parcours joués, `tracabilite.md` complet |

**Livraison** : une archive ZIP de tout le dépôt, avec l'historique des commits locaux, à décompresser
dans un **nouveau** dossier. Rien n'est poussé.

**À prouver sur un poste avec Docker**, si le réseau de l'environnement reste restreint : connexion
Keycloak (dont la double authentification imposée à `adm-0001`), `prisma migrate`, sauvegarde et
restauration par conteneur. Firefox et Edge restent aussi à contrôler. Rien de cela ne sera déclaré
« fait » sans exécution.
