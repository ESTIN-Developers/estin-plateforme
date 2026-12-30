# Matériel (module `materiel`)

Gestion du matériel et des ressources du laboratoire LITAN : inventaire étiqueté par QR code, stock de
composants et emprunts, demandes de matériel, anomalies et maintenance, journal des actions.

- **Adresses** : pages `/materiel/…`, API `/api/v1/materiel/…`
- **Équipe** : Équipe Pokemon. **Product Owner** : Dr. Djenadi
- **Schéma PostgreSQL** : `materiel` (19 tables ; aucun autre schéma n'est lu ni écrit)
- **Documents** : [plan et décisions](docs/plan.md), [traçabilité des user stories](docs/tracabilite.md),
  [contrat d'API](contracts/openapi.yaml)

## Démarrer en local

Il faut Node 24.15 ou plus (version 24), pnpm 12.16.1 et Docker. Depuis la **racine du dépôt** :

```bash
pnpm install

# 1. PostgreSQL (service de P3)
docker compose -f platform/shell/infra/docker-compose.yml up -d postgres

# 2. Tables du module, compilation des paquets partagés (exigée par db:seed),
#    puis données fictives (relançable sans risque : n'écrase rien)
pnpm --filter @estin/materiel-backend db:migrate
pnpm nx run-many -t build -p @estin/materiel-backend
pnpm --filter @estin/materiel-backend db:seed

# 3. Noms des personnes : maquette du référentiel de P2 (laisser ce terminal ouvert)
node platform/core-data/mock/server.mjs
```

Dans un second terminal, sous Linux, macOS ou Git Bash :

```bash
CORE_DATA_URL=http://localhost:4011 IDENTITY_SESSION_SECRET="$(openssl rand -base64 32)" \
  pnpm nx run-many -t dev -p @estin/shell-web @estin/shell-api @estin/identity-keycloak --output-style=stream
```

ou sous PowerShell :

```powershell
$env:CORE_DATA_URL = "http://localhost:4011"
$env:IDENTITY_SESSION_SECRET = "remplacer-par-32-caracteres-au-hasard-ou-plus"
pnpm nx run-many -t dev -p @estin/shell-web @estin/shell-api @estin/identity-keycloak --output-style=stream
```

ou dans l'invite de commandes Windows (`cmd`) :

```bat
set "CORE_DATA_URL=http://localhost:4011"
set "IDENTITY_SESSION_SECRET=remplacer-par-32-caracteres-au-hasard-ou-plus"
pnpm nx run-many -t dev -p @estin/shell-web @estin/shell-api @estin/identity-keycloak --output-style=stream
```

Cette commande démarre la coque, l'API et Keycloak (avec Docker ; le premier démarrage télécharge son
image). Ouvrir <http://localhost:3000/materiel> quand « Ready » et « API hôte prête » sont affichés.
`pnpm dev` convient aussi, mais lance en plus le service de P2, qui s'arrête en erreur s'il n'est pas
configuré ; le module n'en a pas besoin.

### Erreur P1000 ou port 5432 déjà pris

Un autre PostgreSQL installé sur le poste répond à la place de celui de Docker. Changer de port dans
**chaque** terminal, avant l'étape 1 ; le module PFE se connecte aussi au démarrage de l'API :

```bat
set "POSTGRES_PORT=5544"
set "MATERIEL_DATABASE_URL=postgresql://estin:estin-dev@localhost:5544/estin?schema=materiel"
set "PFE_DATABASE_URL=postgresql://estin:estin-dev@localhost:5544/estin?schema=pfe"
```

Pour repartir de zéro :
`docker compose -f platform/shell/infra/docker-compose.yml down -v` efface **toutes** les bases locales,
celles des autres modules comprises.

### Comptes de test

Adresse `<identifiant>@estin.dz`, mot de passe public de P1 : `estin-dev`. Toutes les personnes sont
fictives (loi 18-07).

| Identifiant | Personne | Rôle dans le laboratoire |
|---|---|---|
| `adm-0001` | Sofiane Test-Scolarite | Administrateur |
| `ens-0010` | Meriem Lounis | Responsable d'équipe |
| `ens-0002` | Rayan Yahiaoui | Membre permanent |
| `etu-0083` | Karim Ouali | Membre associé |
| `etu-0055` | Nassim Mansouri | Invité |
| `etu-0001` | Idir Boukhalfa | aucun : accès refusé, message clair |

`adm-0001` doit configurer une application d'authentification (TOTP) à sa première connexion : c'est la
règle de P1 pour les rôles sensibles. Keycloak repart de zéro à chaque démarrage : l'enrôlement aussi,
et l'ancienne entrée de l'application est à supprimer.

## Connexion, comptes et rôles

- **La connexion reste dans Keycloak** (P1). Le module n'a ni page de connexion, ni mot de passe, ni
  création de compte : les comptes se gèrent dans « Comptes », en haut de la plateforme.
- L'écran **Membres** donne à une personne existante un des cinq rôles du laboratoire. Le changement
  s'applique à la requête suivante.
- Deux contrôles s'enchaînent sur chaque route : le jeton et le rôle de plateforme (P1), puis le rôle de
  laboratoire, lu en base. Seule la sonde `health` est publique.
- Il reste toujours au moins un administrateur actif.
- Les noms sont lus chez P2 à l'affichage, avec le jeton de l'appelant ; le module ne garde que les
  identifiants. Un nom que P2 ne donne pas est remplacé par l'identifiant.

## Routes et rôles

Section générée ; après un changement du contrat : `node modules/materiel/tools/routes-matrix.mjs --write`.
Un test du backend échoue si elle n'est plus à jour, un autre si le contrat diffère des rôles appliqués.
Un membre permanent ou associé ne lit que **ses** emprunts, demandes et signalements.

<!-- matrice-routes:debut (générée, ne pas modifier à la main) -->

52 opérations, sous `/api/v1/materiel`.

| Route | Description | Administrateur | Responsable | Permanent | Associé | Invité |
|---|---|---|---|---|---|---|
| `GET /health` | Sonde de santé du module | public | public | public | public | public |
| `GET /me` | Rôle de laboratoire et droits de la personne connectée | oui | oui | oui | oui | oui |
| `GET /members` | Membres du laboratoire | oui | — | — | — | — |
| `POST /members` | Ajouter un membre | oui | — | — | — | — |
| `PATCH /members/{personId}` | Changer le rôle d'un membre, le désactiver ou le réactiver | oui | — | — | — | — |
| `GET /people/{personId}` | Vérifier un identifiant auprès du référentiel avant d'ajouter un membre | oui | — | — | — | — |
| `GET /assignable-members` | Membres actifs, pour choisir un utilisateur ou un intervenant | oui | oui | — | — | — |
| `GET /reference-values` | Catégories, localisations, types de composants et emplacements | oui | oui | oui | oui | oui |
| `POST /reference-values` | Ajouter une valeur à une liste | oui | oui | — | — | — |
| `GET /notifications` | Avis de la personne connectée | oui | oui | oui | oui | oui |
| `POST /notifications/read` | Marquer tous ses avis comme lus | oui | oui | oui | oui | oui |
| `POST /notifications/{id}/read` | Marquer un de ses avis comme lu | oui | oui | oui | oui | oui |
| `GET /journal-entries` | Journal des actions, en lecture seule | oui | — | — | — | — |
| `GET /equipment` | Rechercher et filtrer le matériel | oui | oui | oui | oui | oui |
| `POST /equipment` | Enregistrer un matériel | oui | oui | — | — | — |
| `GET /equipment/filter-options` | Fournisseurs et utilisateurs présents dans l'inventaire | oui | oui | oui | oui | oui |
| `GET /equipment/{id}` | Fiche d'un matériel | oui | oui | oui | oui | oui |
| `PATCH /equipment/{id}` | Modifier, affecter, déplacer ou reprendre un matériel | oui | oui | — | — | — |
| `GET /equipment/{id}/label` | Contenu de l'étiquette à imprimer | oui | oui | — | — | — |
| `GET /equipment/{id}/movements` | Historique des mouvements et affectations, du plus récent au plus ancien | oui | oui | — | — | — |
| `GET /components` | Stock des composants | oui | oui | oui | oui | oui |
| `POST /components` | Ajouter un composant au stock | oui | oui | — | — | — |
| `GET /components/{id}` | Fiche d'un composant | oui | oui | oui | oui | oui |
| `PATCH /components/{id}` | Modifier un composant ou corriger sa quantité | oui | oui | — | — | — |
| `GET /components/{id}/stock-movements` | Mouvements de stock d'un composant | oui | oui | — | — | — |
| `GET /loans` | Emprunts en cours de tout le laboratoire | oui | oui | — | — | — |
| `POST /loans` | Emprunter un composant | oui | oui | oui | — | — |
| `GET /loans/mine` | Mes emprunts en cours | oui | oui | oui | — | — |
| `POST /loans/{id}/returns` | Rendre tout ou partie d'un emprunt | oui | oui | oui | — | — |
| `GET /requests` | Demandes de tout le laboratoire | oui | oui | — | — | — |
| `POST /requests` | Déclarer un besoin | oui | oui | oui | oui | — |
| `GET /requests/mine` | Mes demandes | oui | oui | oui | oui | — |
| `GET /requests/{id}` | Une demande et la date de chaque étape | oui | oui | oui | oui | — |
| `POST /requests/{id}/validation` | Valider une demande en attente | oui | oui | — | — | — |
| `POST /requests/{id}/refusal` | Refuser une demande en attente | oui | oui | — | — | — |
| `POST /requests/{id}/processing` | Passer une demande validée « En cours » | oui | oui | — | — | — |
| `POST /requests/{id}/delivery` | Marquer comme livrée une demande en cours | oui | oui | — | — | — |
| `POST /requests/{id}/integration` | Ajouter une demande livrée au matériel ou au stock | oui | oui | — | — | — |
| `GET /anomalies` | Anomalies signalées dans le laboratoire | oui | oui | — | — | — |
| `POST /anomalies` | Signaler une anomalie sur un équipement | oui | oui | oui | oui | — |
| `GET /anomalies/mine` | Mes signalements | oui | oui | oui | oui | — |
| `GET /anomalies/{id}` | Une anomalie | oui | oui | oui | oui | — |
| `POST /anomalies/{id}/handling` | Prendre en charge une anomalie signalée | oui | oui | — | — | — |
| `POST /anomalies/{id}/resolution` | Résoudre une anomalie prise en charge | oui | oui | — | — | — |
| `GET /interventions` | Historique des interventions techniques | oui | oui | — | — | — |
| `POST /interventions` | Enregistrer une intervention | oui | oui | — | — | — |
| `GET /maintenance-plans` | Maintenances préventives, par échéance | oui | oui | — | — | — |
| `POST /maintenance-plans` | Planifier une maintenance préventive | oui | oui | — | — | — |
| `PATCH /maintenance-plans/{id}` | Modifier, suspendre ou reprendre une maintenance | oui | oui | — | — | — |
| `POST /maintenance-plans/{id}/completion` | Marquer une échéance comme effectuée | oui | oui | — | — | — |
| `GET /dashboard` | Tableau de bord selon le rôle | oui | oui | oui | oui | oui |
| `GET /backups/latest` | Dernière sauvegarde de la base | oui | — | — | — | — |

<!-- matrice-routes:fin -->

## Variables d'environnement

Aucune n'est obligatoire en local, sauf les deux de la commande de démarrage ci-dessus.

| Variable | Rôle | Par défaut |
|---|---|---|
| `MATERIEL_DATABASE_URL` | Base du module | `postgresql://estin:estin-dev@localhost:5432/estin?schema=materiel` |
| `MATERIEL_PUBLIC_URL` | Adresse de la plateforme écrite dans les QR codes | `http://localhost:3000` |
| `CORE_DATA_URL` | Référentiel de P2 | `http://localhost:4010` (maquette Prism) |
| `MATERIEL_ADMIN_PERSON_ID` | Premier administrateur créé par `db:seed` | `adm-0001` |
| `MATERIEL_SEED_DEMO` | `false` : `db:seed` ne crée que l'administrateur et les listes | `true` |
| `MATERIEL_BACKUP_DIR` | Dossier des sauvegardes | `modules/materiel/backups/` (ignoré par git) |
| `MATERIEL_BACKUP_CONTAINER` | Conteneur PostgreSQL à sauvegarder | service `postgres` du Compose de P3 |
| `MATERIEL_BACKUP_DATABASE`, `MATERIEL_BACKUP_USER` | Base et utilisateur | `estin`, `estin` |

Préférer la maquette « données » (4011) à Prism (4010) : Prism renvoie la même fiche pour tout le monde,
que le module écarte ; les écrans montrent alors des identifiants au lieu des noms.

## Vérifier

```bash
pnpm nx run-many -t lint test build -p @estin/materiel-backend @estin/materiel-frontend
pnpm --filter @estin/materiel-backend test:db      # PostgreSQL requis ; bases jetables
node --test modules/materiel/tools/backup.test.mjs # Docker requis ; bases jetables

# Parcours dans un vrai navigateur, plateforme démarrée et db:seed lancé
pnpm --filter @estin/materiel-frontend exec playwright install chromium
pnpm --filter @estin/materiel-frontend test:e2e
```

Les parcours enrôlent eux-mêmes `adm-0001` et gardent la clé dans `frontend/e2e/.auth/` (ignoré par git).
S'il a déjà une application d'authentification, redémarrer la plateforme avant de les lancer. Ils
laissent des lignes fictives dans la base locale.

Next 16.4.3 a une faille de sécurité connue ; la mise à jour appartient à P3 (déjà demandée par PFE).
Lancé par un assistant IA, `next build` ou `next dev` s'arrête une fois pour le signaler : relancer.

`pnpm verifier` échoue sur **un** test de la coque, `portail.spec.tsx` : il exige que `hello` soit le dernier
module, ce que tout module ajouté par `pnpm module:creer` contredit. Correction d'une ligne demandée à P3.

## Sauvegarde et restauration

```bash
node modules/materiel/tools/backup.mjs --garder 30          # sauvegarde, garde les 30 dernières
node modules/materiel/tools/restore.mjs <fichier> --essai   # restaure dans une base jetable
node modules/materiel/tools/restore.mjs <fichier> --remplacer
```

Seul le schéma `materiel` est copié. Chaque fichier est relu avant d'être gardé, et l'administrateur voit
la date sur son tableau de bord. `--remplacer` sauvegarde d'abord l'état actuel, puis remplace tout en
une transaction ; arrêter l'API hôte pendant ce temps.

**Le module ne planifie pas la sauvegarde lui-même** : c'est à faire une fois sur le serveur.

- Linux, chaque nuit à 2 h (`crontab -e`) :

  ```cron
  0 2 * * * cd /chemin/estin-plateforme && node modules/materiel/tools/backup.mjs --garder 30 >> /var/log/materiel-backup.log 2>&1
  ```

- Windows, dans une console administrateur :

  ```bat
  schtasks /Create /TN "Sauvegarde materiel" /SC DAILY /ST 02:00 /TR "cmd /c cd /d C:\chemin\estin-plateforme && node modules\materiel\tools\backup.mjs --garder 30"
  ```

Copier les fichiers sur une autre machine et lancer un `--essai` chaque mois.

## Mise en service sur l'intranet

- **HTTPS obligatoire** : les jetons et les cookies de session passent par ce lien. Le Caddy de
  développement est en HTTP ; P3 doit fournir le certificat et l'adresse de recette.
- `MATERIEL_PUBLIC_URL` doit être l'adresse que les téléphones atteignent, **réglée avant d'imprimer les
  étiquettes**. Tant qu'elle vise `localhost`, l'écran prévient que le QR code ne s'ouvre que sur ce poste.
  P1 doit admettre la même adresse dans le realm.
- Lancer `db:migrate`, puis `db:seed` avec `MATERIEL_SEED_DEMO=false` et `MATERIEL_ADMIN_PERSON_ID`.
- Démarrer **une seule** API hôte ou plusieurs : les rappels horaires et les alertes ne doublent pas.
- **Journal d'accès** : une ligne JSON par requête sur la sortie standard (`MaterielAccess` : date, route,
  statut, durée, identifiant), sans nom, jeton, paramètre ni contenu. La conservation dépend du serveur.

## Limites connues

- Les connexions réussies ou échouées ne sont pas journalisées : le realm de P1 ne les enregistre pas. Le
  module trace l'accès au module, au plus une fois par demi-heure et par personne.
- Un étudiant voit l'identifiant des autres étudiants, pas leur nom : P2 le lui refuse. `adm-0001` n'a pas
  de fiche chez P2.
- Sur téléphone, l'en-tête de la coque dépasse de l'écran (103 px à 390 px de large), sur toutes les pages
  de la plateforme. Les écrans du module, eux, tiennent.
- Les avis s'affichent sur l'accueil du module ; il n'y a pas de courriel.

## Demandes en attente auprès de la plateforme

Inscrites dans [`interfaces.md`](../../docs/coordination/interfaces.md), section « Module matériel ».

- **P1** : événements de connexion dans le realm ; adresse réseau admise pour le scan sur téléphone.
- **P2** : nom d'affichage lisible par tout membre ; fiche pour `adm-…`.
- **P3** : test du portail (bloque la CI) ; en-tête et menu de la coque sur téléphone ; `CODEOWNERS` ; `test:db`
  en CI ; variables et migrations en recette.

Composants locaux (`frontend/src/ui/`), à remplacer par ceux de la coque (`platform-request`) : liste de
choix, zone de texte, case à cocher, tableau qui devient des cartes sur téléphone, pagination, liste de
faits, pastille d'état, lien en forme de bouton, menu interne repliable.

## Organisation du code

| Dossier | Contenu |
|---|---|
| `contracts/openapi.yaml` | Contrat, écrit avant le code ; les tests y confrontent routes, rôles et réponses |
| `backend/src/lab/` | Rôles du laboratoire, matrice des droits, guard, trace des refus |
| `backend/src/equipment/`, `components/`, `requests/`, `maintenance/` | Un dossier par domaine |
| `backend/src/journal/`, `notifications/`, `dashboard/`, `members/` | Fonctions communes |
| `backend/src/directory/` | Noms des personnes, demandés à P2 |
| `backend/prisma/` | Schéma, migration, données fictives |
| `frontend/src/pages/` | Écrans ; tous les textes sont dans `frontend/src/i18n/fr.ts` |
| `frontend/e2e/` | Parcours dans le navigateur |
| `tools/` | Sauvegarde, restauration, matrice du README |
