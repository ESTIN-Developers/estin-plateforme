# Sauvegardes et restauration PostgreSQL (Noyau de données)

Résumé : sauvegardes automatiques et testées du référentiel (`@estin/core-data-api`, schéma
PostgreSQL `core_data`, extensible aux futurs schémas modules) pour garantir la reprise après
incident (issue #13 — A2-06 « Auto save »). Décision et propositions : ADR-0012
(`docs/adr/0012-politique-sauvegarde-postgresql.md`, statut `Proposé`).

## Périmètre

- Scripts : `platform/core-data/ops/backup/` (`backup.sh`, `restore.sh`, `notify.sh`, `backup.ps1`,
  `test-restore.sh`).
- Données concernées : schéma `core_data` (9 tables : `academic_years`, `semesters`,
  `departments`, `cohorts`, `groups`, `students`, `enrollments`, `teachers`, `rooms`, leurs types
  et séquences `student_id_seq` / `teacher_id_seq`). Les futurs schémas modules s'ajoutent dans
  `BACKUP_SCHEMAS`.
- Aucune donnée réelle n'est utilisée dans les exemples (loi 18-07). Aucun secret réel n'est
  présent dans le dépôt : tout passe par des variables d'environnement et des valeurs fictives
  manifestement fausses (`.env.example`).

## Politique de sauvegarde

### Ce qui est décidé (P2, dans le dépôt)

| Sujet | Décision |
|---|---|
| Outil | `pg_dump` au format custom (`-Fc`), **un dump par schéma** |
| Schémas | `BACKUP_SCHEMAS` (liste séparée par des virgules, défaut `core_data`) |
| Intégrité | Empreinte SHA-256 par dump (`.sha256`), vérifiée avant restauration |
| Chiffrement | Optionnel via OpenSSL (`enc -aes-256-cbc -pbkdf2 -salt`), passphrase lue dans un fichier **hors dépôt** (`BACKUP_PASSPHRASE_FILE`) |
| Emplacement | `BACKUP_DIR`, **hors dépôt** |
| Alerte | `notify.sh` : `stderr` + journal `alerts.log`, POST vers `BACKUP_ALERT_WEBHOOK_URL` uniquement si définie |
| Garde-fous restauration | Refus si la base cible n'est pas vide ou si c'est la base de dev `localhost:5432/estin`, sauf `--force` |
| Journal | `$BACKUP_LOG_DIR` (défaut `$BACKUP_DIR/logs`) : `backup.log`, `restore.log`, `alerts.log` |
| Codes de sortie | Non nul en cas d'échec |

### Ce qui est proposé à la DSI (à valider)

Ces éléments sont des **propositions** tant que la DSI ne les a pas validés (voir ADR-0012) :

- **Fréquence** : une sauvegarde quotidienne (fenêtre proposée 02 h 00 UTC) et une sauvegarde
  avant chaque migration de schéma (`prisma migrate deploy`).
- **Rétention** : 7 sauvegardes quotidiennes glissantes + 4 sauvegardes hebdomadaires (archivage
  dans `weekly/` le dimanche par défaut, `BACKUP_WEEKLY_DAY=7`).
- **Chiffrement** : obligatoire en staging et en production ; passphrase fournie par un fichier
  hors dépôt et gérée par P3 (coffre ou secret de workflow).
- **Emplacement hors site** : `BACKUP_DIR` sur un volume dédié, copie hors site selon la politique
  DSI ; les sauvegardes ne passent jamais par Git.
- **RPO / RTO proposés** : RPO 24 h en fonctionnement normal et 0 avant migration ; RTO 1 h.
- **Alerte** : webhook vers le canal d'astreinte DSI (destinataires à désigner).
- **Tests de restauration** : avant chaque mise en production et périodiquement (mensuel proposé)
  sur staging.

## Arborescence produite

```text
$BACKUP_DIR/
├── core_data/
│   ├── core_data_20261222-020000.dump.enc
│   ├── core_data_20261222-020000.dump.enc.sha256
│   └── weekly/
│       ├── core_data_20261221-020000.dump.enc
│       └── core_data_20261221-020000.dump.enc.sha256
└── logs/
    ├── backup.log
    ├── restore.log
    └── alerts.log
```

Sans chiffrement, le suffixe est `.dump` (sans `.enc`). Les noms sont horodatés en UTC
(`AAAAMMJJ-HHMMSS`) et se trient chronologiquement.

## Variables d'environnement

| Variable | Obligatoire | Défaut | Rôle |
|---|---|---|---|
| `DATABASE_URL` | oui (backup) | — | URL PostgreSQL source ; le paramètre `?schema=…` est ignoré, les schémas viennent de `BACKUP_SCHEMAS` |
| `BACKUP_DIR` | oui | — | Répertoire de destination **hors dépôt** |
| `BACKUP_SCHEMAS` | non | `core_data` | Schémas à sauvegarder, séparés par des virgules |
| `BACKUP_RETENTION_DAILY` | non | `7` | Nombre de dumps quotidiens conservés |
| `BACKUP_RETENTION_WEEKLY` | non | `4` | Nombre de dumps hebdomadaires conservés |
| `BACKUP_WEEKLY_DAY` | non | `7` | Jour ISO (1 = lundi … 7 = dimanche) archivé en hebdomadaire |
| `BACKUP_PASSPHRASE_FILE` | non | — | Fichier de passphrase **hors dépôt** ; vide = dump en clair avec avertissement |
| `BACKUP_LOG_DIR` | non | `$BACKUP_DIR/logs` | Répertoire des journaux |
| `BACKUP_ALERT_WEBHOOK_URL` | non | — | Webhook d'alerte ; si vide, pas de POST (journal et `stderr` seulement) |
| `BACKUP_DUMP_FILE` / `TARGET_DATABASE_URL` | non | — | Alternative aux arguments positionnels de `restore.sh` (utilisé par `backup.ps1`) |

Voir `platform/core-data/ops/backup/.env.example` : **valeurs fictives uniquement**. Copier la
configuration **hors du dépôt** (ex. `/etc/estin/backup.env`) et limiter les permissions.

## Exemples de commandes

### Sauvegarde chiffrée (Linux / conteneur)

```bash
export DATABASE_URL='postgresql://estin:estin-dev@localhost:5432/estin?schema=core_data'
export BACKUP_DIR='/var/backups/estin-exemple'
export BACKUP_SCHEMAS='core_data'
export BACKUP_RETENTION_DAILY=7
export BACKUP_RETENTION_WEEKLY=4
export BACKUP_PASSPHRASE_FILE='/run/secrets/estin_backup_passphrase_exemple'

bash platform/core-data/ops/backup/backup.sh
```

Depuis l'image `postgres:18.6` (outils `pg_dump`, `pg_restore`, `openssl`, `sha256sum` déjà
présents, aucune dépendance ajoutée) :

```bash
docker run --rm --add-host=host.docker.internal:host-gateway \
  -v "$PWD/platform/core-data/ops/backup:/scripts:ro" \
  -v "/var/backups/estin-exemple:/backup" \
  -v "/chemin/hors/depot/passphrase:/run/secrets/backup_passphrase:ro" \
  -e DATABASE_URL='postgresql://estin:estin-dev@host.docker.internal:5432/estin?schema=core_data' \
  -e BACKUP_DIR=/backup \
  -e BACKUP_SCHEMAS=core_data \
  -e BACKUP_PASSPHRASE_FILE=/run/secrets/backup_passphrase \
  --entrypoint bash postgres:18.6 /scripts/backup.sh
```

### Windows (PowerShell, wrapper Docker)

```powershell
.\platform\core-data\ops\backup\backup.ps1 `
  -BackupDir 'D:\sauvegardes-estin' `
  -DatabaseUrl 'postgresql://estin:estin-dev@localhost:5432/estin?schema=core_data' `
  -Schemas 'core_data' `
  -RetentionDaily 7 -RetentionWeekly 4 `
  -PassphraseFile 'D:\secrets-estin\passphrase-exemple.txt'
```

Le wrapper remplace `localhost` par `host.docker.internal` pour joindre PostgreSQL depuis le
conteneur Docker Desktop, monte les scripts et le répertoire de sauvegarde, et transmet les
valeurs sensibles par variables d'environnement (jamais en arguments visibles).

## Restauration pas à pas pour la DSI

> **Règle d'or** : restaurer d'abord dans une base **vide** de vérification, contrôler les
> comptes, puis basculer le service. Ne jamais restaurer sur la base de développement
> `localhost:5432/estin` sans `--force` explicite.

1. **Identifier la sauvegarde et son empreinte** :

   ```bash
   ls -l /var/backups/estin-exemple/core_data/
   cat /var/backups/estin-exemple/core_data/core_data_20261222-020000.dump.enc.sha256
   ```

2. **Créer une base cible vide** (exemple sur un serveur de reprise ; remplacez les valeurs) :

   ```bash
   createdb -h pg-reprise.exemple.invalid -U estin estin_reprise
   ```

3. **Vérifier le checksum, déchiffrer et restaurer** (le script refuse une base non vide) :

   ```bash
   export BACKUP_PASSPHRASE_FILE='/run/secrets/estin_backup_passphrase_exemple'
   export BACKUP_LOG_DIR='/var/backups/estin-exemple/logs'
   bash platform/core-data/ops/backup/restore.sh \
     /var/backups/estin-exemple/core_data/core_data_20261222-020000.dump.enc \
     'postgresql://estin:<mot_de_passe_cible>@pg-reprise.exemple.invalid:5432/estin_reprise?schema=core_data'
   ```

   En cas de dump en clair, `BACKUP_PASSPHRASE_FILE` n'est pas nécessaire. `--force` ne doit
   être utilisé que sur ordre explicite de la DSI (il autorise une base non vide ou la base de
   développement et ajoute `--clean --if-exists` à `pg_restore`).

4. **Contrôler les données restaurées** (comptes attendus du jeu de référence) :

   ```bash
   psql 'postgresql://estin:<mot_de_passe_cible>@pg-reprise.exemple.invalid:5432/estin_reprise' \
     -c "SELECT 'students' AS t, count(*) FROM core_data.students
         UNION ALL SELECT 'enrollments', count(*) FROM core_data.enrollments
         UNION ALL SELECT 'teachers', count(*) FROM core_data.teachers
         UNION ALL SELECT 'departments', count(*) FROM core_data.departments
         UNION ALL SELECT 'cohorts', count(*) FROM core_data.cohorts
         UNION ALL SELECT 'groups', count(*) FROM core_data.groups
         UNION ALL SELECT 'academic_years', count(*) FROM core_data.academic_years
         UNION ALL SELECT 'semesters', count(*) FROM core_data.semesters
         UNION ALL SELECT 'rooms', count(*) FROM core_data.rooms;"
   ```

   Attendu après un *seed* frais : 106 étudiants, 106 inscriptions, 24 enseignants,
   3 départements, 10 promotions, 12 groupes, 2 années, 4 semestres, 21 salles (si des données
   ont été saisies depuis le *seed*, les comptes peuvent être supérieurs).

5. **Démarrer le service sur la base restaurée et vérifier la santé** :

   ```bash
   DATABASE_URL='postgresql://estin:<mot_de_passe_cible>@pg-reprise.exemple.invalid:5432/estin_reprise?schema=core_data' \
   PORT=3333 \
   pnpm --filter @estin/core-data-api start
   # Autre terminal :
   curl -fsS http://localhost:3333/api/v1/core-data/health
   # Attendu : {"status":"ok","version":"0.4.0"}
   ```

6. **Basculer le trafic** vers l'instance restaurée, surveiller les journaux, puis déclarer
   l'incident clos après contrôle métier. Consigner l'heure de début, la sauvegarde utilisée
   (nom + empreinte) et l'heure de retour à la normale (mesure du RTO réel).

## Procédure de test de restauration

Le test de bout en bout est fourni et rejouable localement (Docker + `postgres:18.6`, Git Bash
sous Windows ou bash sous Linux). Il crée **uniquement** son propre conteneur jetable
`estin-backup-test` sur un port libre et ne touche jamais à `estin-ci-pg` ni au port 5432 :

```bash
bash platform/core-data/ops/backup/test-restore.sh
```

Ce que fait le script :

1. démarre `estin-backup-test` (`postgres:18.6`, port libre) et crée une base source
   `estin_source` et une base vide `estin_restore` ;
2. applique les migrations et le *seed* sur `estin_source`, puis sauvegarde avec `backup.sh`
   (chiffrée AES-256, checksum SHA-256, rétention 7/4) ;
3. restaure dans `estin_restore` avec `restore.sh` et compare les comptes des 9 tables et des
   séquences `student_id_seq` / `teacher_id_seq` avec la source ;
4. construit et démarre `@estin/core-data-api` sur la base restaurée, puis vérifie
   `GET /api/v1/core-data/health` (`{"status":"ok","version":"0.4.0"}`) ;
5. vérifie les échecs : dump corrompu → `restore.sh` échoue et `notify.sh` alerte (journal +
   POST webhook vers un serveur de test local), base cible non vide refusée, base de dev refusée
   sans `--force` ;
6. vérifie la rotation de rétention (3 quotidiennes / 2 hebdomadaires) sans empreinte orpheline ;
7. supprime uniquement `estin-backup-test` et son répertoire temporaire en cas de succès.

Le test doit être relancé après toute mise à jour de l'image PostgreSQL, des scripts ou du
schéma. Un échec doit être corrigé, jamais contourné.

## Que faire en cas d'alerte

1. **Lire le message** (reçu sur le canal d'astreinte, `stderr` et `alerts.log`) : il indique
   l'étape en échec (schéma, `pg_dump`, chiffrement, checksum, rotation) sans jamais contenir de
   mot de passe ni de passphrase.
2. **Consulter `backup.log` / `restore.log`** dans `BACKUP_LOG_DIR` pour le détail horodaté.
3. **Diagnostiquer** selon la cause probable :
   - `DATABASE_URL est obligatoire` ou erreur de connexion : PostgreSQL source arrêté ou URL
     invalide ;
   - `BACKUP_DIR est obligatoire` / erreur d'écriture : volume absent, plein ou droits
     insuffisants ;
   - `BACKUP_PASSPHRASE_FILE introuvable` : secret non monté (voir P3) ;
   - `le dump ... est vide` : schéma inexistant dans `BACKUP_SCHEMAS` ou base vide ;
   - `checksum SHA-256 invalide` : fichier altéré ou tronqué → **ne pas restaurer**, privilégier
     une sauvegarde antérieure valide ;
   - `base cible n'est pas vide` : créer une base vide dédiée (ou `--force` sur décision DSI).
4. **Corriger puis relancer** la sauvegarde et vérifier le nouveau fichier `.sha256`.
5. **Tester une restauration** si la sauvegarde de la veille a échoué pendant plusieurs jours.
6. **Escalader à la DSI** si deux exécutions consécutives échouent ou si aucune sauvegarde
   valide n'est disponible. Ne jamais désactiver l'alerte ni supprimer les journaux.

## Sécurité et limites

- **Aucun secret dans le dépôt** : `.env`, passphrases, clés et sauvegardes sont ignorés par
  `platform/core-data/ops/backup/.gitignore` ; `.env.example` ne contient que des valeurs
  fictives (URL de webhook en `.invalid`).
- **Pas de PITR / WAL** : une panne entre deux sauvegardes peut perdre jusqu'au RPO retenu (24 h
  proposé) ; le dump pré-migration couvre le RPO 0 avant migration.
- **Rétention locale** : la copie hors site et sa rétention restent à organiser par la DSI/P3.
- **Planification** : P2 ne modifie pas `.github/` ni `platform/shell/` ; l'exemple de cron et
  de workflow GitHub Actions à intégrer par P3 est dans
  `platform/core-data/docs/backup-cron-proposition.md`, et la demande est tracée dans
  `docs/coordination/interfaces.md`.
