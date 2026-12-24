# ADR-0010 — Politique de sauvegarde PostgreSQL

- **Statut** : Proposé
- **Date** : 2026-12-22
- **Proposé par** : P2 — Noyau de données
- **Équipes impactées** : P3 (planification sur staging, gestion des secrets, alerte), DSI
  (validation de la politique : RPO, RTO, rétention, chiffrement, emplacement), P2 (outillage de
  sauvegarde et de restauration)

## Contexte

L'issue #13 (« A2-06 : Auto save ») demande, pour la DSI, des sauvegardes automatiques et testées
afin de garantir la reprise après incident. À ce jour, aucun mécanisme de sauvegarde ni de
restauration n'existe : le référentiel du noyau de données (`@estin/core-data-api`) vit dans
PostgreSQL, schéma `core_data`, alimenté par les migrations et le *seed* Prisma
(`platform/core-data/prisma/`, `platform/core-data/data/`).

Les futurs modules métier ajouteront leurs propres schémas PostgreSQL. La sauvegarde doit donc
être **par schéma** et accepter une liste de schémas configurable, sans être codée en dur sur
`core_data`. Elle doit aussi respecter les règles du dépôt : aucune donnée réelle (loi 18-07),
aucun secret dans le dépôt, aucune nouvelle dépendance npm, aucune modification des fichiers racine
gérés par P3.

Deux niveaux doivent être distingués dans cet ADR :

- la **décision** de P2 porte sur l'outillage, le format des archives, les garde-fous et les scripts
  livrés dans `platform/core-data/ops/backup/` ;
- la **proposition** soumise à la DSI porte sur la politique d'exploitation : fréquence, rétention,
  chiffrement obligatoire ou non, RPO, RTO, emplacement hors site, destinataires des alertes.

## Options envisagées

1. **`pg_basebackup` ou archivage WAL continu (PITR)** — permet une reprise à la seconde près, mais
   exige une infrastructure dédiée (archive WAL, stockage, supervision) et ne correspond pas au
   besoin immédiat d'un référentiel de taille modeste. Réservé à une évolution ultérieure.
2. **`pg_dump` format SQL texte, un fichier pour toute la base** — simple, mais restauration
   sélective impossible, volume plus important, et un seul gros fichier couple tous les schémas :
   une erreur sur un schéma bloque la sauvegarde des autres.
3. **`pg_dump` format custom (`-Fc`), un dump par schéma, liste de schémas configurable** — format
   compressé et restaurable sélectivement par `pg_restore`, compatible avec `postgres:18.6`
   (`pg_dump` et `pg_restore` présents dans l'image), lisible par la DSI sans outil propriétaire.
   Chaque schéma produit un fichier horodaté indépendant, vérifiable par empreinte SHA-256 et
   chiffrable sans dépendance supplémentaire (OpenSSL est aussi présent dans l'image).
4. **Snapshot de volume Docker** — dépend du moteur et de l'hôte, non portable, ne garantit pas la
   cohérence transactionnelle d'une base en cours d'écriture.

## Décision (P2 — outillage et garde-fous)

Option 3. Les scripts livrés dans `platform/core-data/ops/backup/` mettent en œuvre l'outillage
suivant ; ils sont la référence pour staging et la production :

- **Outil** : `pg_dump` au format custom (`-Fc`), **un dump par schéma** listé dans
  `BACKUP_SCHEMAS` (séparés par des virgules, défaut `core_data`). Les futurs schémas modules
  s'ajoutent par configuration, sans modifier les scripts. Les données sont donc sauvegardées
  schéma par schéma, avec leurs types, tables, index, contraintes, séquences et données.
- **Nommage et intégrité** : `<schéma>_<AAAAMMJJ-HHMMSS>.dump[.enc]` ; chaque dump est accompagné
  d'un fichier `.sha256` calculé sur le fichier finalement stocké (chiffré le cas échéant).
- **Chiffrement** : optionnel dans les scripts, réalisé avec `openssl enc -aes-256-cbc -pbkdf2
  -salt` (OpenSSL déjà présent dans l'image `postgres:18.6`, aucune dépendance ajoutée). La
  passphrase est lue depuis un **fichier hors dépôt** désigné par `BACKUP_PASSPHRASE_FILE` ; elle
  n'est jamais passée en argument de ligne de commande, ni affichée, ni journalisée. Sans fichier
  de passphrase, le dump est produit en clair avec un avertissement explicite (voir la proposition
  DSI ci-dessous pour l'exigence en production).
- **Emplacement** : les sauvegardes et journaux sont écrits dans `BACKUP_DIR`, **hors du dépôt**
  (variable obligatoire). Le dépôt ignore localement sauvegardes, clés et journaux
  (`platform/core-data/ops/backup/.gitignore`).
- **Restauration** : `restore.sh` vérifie l'empreinte `.sha256`, déchiffre si nécessaire, puis
  restaure avec `pg_restore` vers une base cible. **Garde-fous** : refus si la base cible n'est pas
  vide (objets utilisateur présents), refus si la cible est la base de développement
  `localhost:5432/estin` (ou `127.0.0.1:5432/estin`), sauf option explicite `--force`.
- **Journal et code de sortie** : chaque exécution écrit dans un journal sous `BACKUP_DIR` ; tout
  échec renvoie un code de sortie non nul.
- **Alerte** : en cas d'échec, `notify.sh` écrit un message sur `stderr` et dans le journal, puis
  effectue un POST JSON vers `BACKUP_ALERT_WEBHOOK_URL` **uniquement si la variable est définie**.
  Aucune URL réelle ni aucun secret n'est présent dans le dépôt ; `.env.example` ne contient que
  des valeurs manifestement fictives.
- **Wrapper Windows** : `backup.ps1` exécute les scripts via un conteneur `postgres:18.6` éphémère,
  sans dépendance supplémentaire sur le poste.
- **Test de restauration** : `test-restore.sh` démarre un conteneur jetable `estin-backup-test`
  (image `postgres:18.6`, port libre), applique migrations et *seed* sur une base source, sauvegarde
  avec `backup.sh`, restaure dans une base vide avec `restore.sh`, compare les comptes de lignes
  table par table (les 9 tables réelles de `core_data`), démarre `@estin/core-data-api` sur la base
  restaurée et vérifie `GET /api/v1/core-data/health`, teste l'échec sur dump corrompu (échec de
  `restore.sh` + déclenchement de `notify.sh`), le refus de restaurer vers une base non vide et la
  rotation de rétention, puis supprime uniquement son propre conteneur.

## Proposition soumise à la DSI (à valider)

Les éléments suivants sont **proposés** par P2 et restent des **propositions** tant que la DSI ne
les a pas validés :

- **Fréquence proposée** : une sauvegarde **quotidienne** (fenêtre proposée : 02 h 00 UTC) et une
  sauvegarde **avant chaque migration** de schéma (déploiement `prisma migrate deploy`).
- **Rétention proposée** : **7 sauvegardes quotidiennes** glissantes et **4 sauvegardes
  hebdomadaires** (archivage hebdomadaire des dumps du dimanche dans `weekly/` avant purge des
  quotidiens), soit environ un mois d'historique.
- **Chiffrement proposé** : **obligatoire** en staging et en production ; la passphrase est fournie
  par un fichier hors dépôt (gestion par P3, par exemple secret de workflow ou coffre), avec une
  rotation périodique à définir par la DSI. La conservation de la clé doit être distincte de celle
  des sauvegardes.
- **Emplacement proposé** : `BACKUP_DIR` sur un volume dédié hors dépôt, répliqué hors site selon
  la politique de la DSI ; les sauvegardes ne transitent pas par Git.
- **RPO proposé** : **24 heures** en fonctionnement normal, **0** avant une migration (dump
  pré-migration obligatoire).
- **RTO proposé** : **1 heure** pour restaurer `core_data` et redémarrer le service, à partir d'une
  sauvegarde vérifiée.
- **Alerte proposée** : webhook (canal de la DSI ou outil d'astreinte) en cas d'échec de sauvegarde
  ou de restauration ; destinataires et canal exacts à désigner par la DSI.
- **Test de restauration proposé** : exécution automatique du test de bout en bout avant chaque
  mise en production et périodiquement (proposition : mensuelle) sur staging.

## Limites

- **Pas de PITR** : pas d'archivage WAL continu ; une panne survenue entre deux sauvegardes peut
  perdre jusqu'au RPO retenu (24 h par défaut). Le RPO 0 n'est garanti qu'avant une migration, grâce
  au dump pré-migration.
- **Pas de haute disponibilité** : la sauvegarde permet la reprise après incident, pas la
  continuité de service.
- **Chiffrement optionnel dans les scripts** : si `BACKUP_PASSPHRASE_FILE` n'est pas fourni, le
  dump est en clair. L'obligation en staging/production relève de la configuration P3/DSI.
- **Pas de sauvegarde des secrets ni des volumes non PostgreSQL** (realm Keycloak, fichiers) :
  chaque composant reste responsable de ses propres sauvegardes.
- **Pas de planification dans ce dépôt** : P2 ne modifie ni `.github/` ni `platform/shell/` ; le
  cron ou le workflow GitHub Actions est une proposition documentée à intégrer par P3
  (`platform/core-data/docs/backup-cron-proposition.md`).
- **Rétention locale** : la rotation est locale à `BACKUP_DIR` ; la copie hors site et sa
  rétention restent à définir par la DSI.
- **Dépendance à l'image PostgreSQL** : les scripts s'appuient sur `pg_dump`, `pg_restore`,
  `sha256sum`, `openssl` et `curl` présents dans `postgres:18.6` (vérifié) ; une version majeure
  ultérieure devra être revalidée par le test de restauration.

## Points à valider par la DSI

1. **RPO** : 24 h en fonctionnement normal et 0 avant migration conviennent-ils ?
2. **RTO** : 1 h de restauration et redémarrage du service conviennent-ils ?
3. **Chiffrement** : chiffrement obligatoire en staging/production, algorithme OpenSSL
   AES-256-CBC + PBKDF2, gestion et rotation de la passphrase par fichier hors dépôt.
4. **Rétention** : 7 quotidiennes + 4 hebdomadaires, ou une durée plus longue/réglementaire ?
5. **Emplacement** : volume `BACKUP_DIR` hors dépôt, copie hors site, rétention hors site.
6. **Fenêtre et fréquence** : quotidienne à 02 h 00 UTC + avant chaque migration.
7. **Alerte** : canal, webhook et destinataires des alertes d'échec.
8. **Tests de restauration** : fréquence (mensuelle proposée) et environnement cible (staging).

## Conséquences

- P2 livre les scripts, le wrapper Windows, l'exemple de configuration et la documentation
  (`platform/core-data/ops/backup/`, `platform/core-data/docs/sauvegardes.md`) ; aucun fichier de
  `.github/` ni de `platform/shell/` n'est modifié.
- P3 est destinataire d'une demande unique dans `docs/coordination/interfaces.md` : intégrer la
  planification (cron ou workflow GitHub Actions) et l'alerte sur staging, avec les secrets gérés
  par P3.
- Le test de restauration de bout en bout est rejouable localement avec Docker et `postgres:18.6`,
  sans toucher à la base de développement ni au conteneur `estin-ci-pg`.
- Aucune nouvelle dépendance npm, aucune donnée réelle, aucun secret dans le dépôt.
- L'ADR reste `Proposé` jusqu'à validation par la DSI et le comité d'architecture.
