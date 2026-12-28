# Proposition P3 — planification et alerte des sauvegardes PostgreSQL

> **Document à l'attention de P3 (infra/staging).** Ce fichier est un **exemple en texte** : P2
> n'écrit ni dans `.github/` ni dans `platform/shell/`. À intégrer par P3 sur staging (et la
> production selon la décision DSI), en lien avec l'issue #27 (« déployé sur staging ») et
> l'ADR-0012 (`docs/adr/0012-politique-sauvegarde-postgresql.md`, statut `Proposé`).
>
> Aucun secret ni URL réelle dans ce document : utiliser les secrets de l'environnement ou de
> GitHub (`${{ secrets.… }}`), jamais de valeur en clair dans le dépôt.

## 1. Hypothèses

- Scripts P2 : `platform/core-data/ops/backup/` (`backup.sh`, `restore.sh`, `notify.sh`,
  `backup.ps1`) ; documentation : `platform/core-data/docs/sauvegardes.md`.
- Image utilisée : `postgres:18.6` (contient `pg_dump`, `pg_restore`, `psql`, `sha256sum`,
  `openssl`, `bash` ; pas de `curl`, `notify.sh` gère ce cas).
- Variables à fournir par l'infrastructure (valeurs fictives ici) :
  - `DATABASE_URL` : URL PostgreSQL de l'environnement ciblé ;
  - `BACKUP_DIR` : volume **hors dépôt** persistant (ex. `/var/backups/estin` sur staging) ;
  - `BACKUP_SCHEMAS` : `core_data` (ajouter les schémas modules au fur et à mesure) ;
  - `BACKUP_RETENTION_DAILY=7`, `BACKUP_RETENTION_WEEKLY=4` (proposition à valider DSI) ;
  - `BACKUP_PASSPHRASE_FILE` : chemin d'un fichier de passphrase hors dépôt, monté en secret ;
  - `BACKUP_ALERT_WEBHOOK_URL` : URL d'alerte fournie par la DSI via secret (jamais commitée).
- Choix d'hébergement des secrets : secret de l'orchestrateur ou de GitHub Actions (ex.
  `ESTIN_BACKUP_DATABASE_URL`, `ESTIN_BACKUP_PASSPHRASE`, `ESTIN_BACKUP_WEBHOOK_URL`), monté
  dans un fichier temporaire supprimé en fin de job. Ne jamais journaliser ces valeurs.

## 2. Option A — cron sur le serveur d'infrastructure (staging / VM)

Exemple de fichier `/etc/cron.d/estin-backup` (à adapter par P3 ; l'utilisateur système doit
avoir accès à Docker ou aux commandes PostgreSQL/OpenSSL) :

```cron
# Sauvegarde quotidienne du référentiel à 02h00 UTC (horaires proposés, à valider DSI).
SHELL=/bin/bash
PATH=/usr/local/bin:/usr/bin:/bin
0 2 * * * estin . /etc/estin/backup.env && bash /opt/estin/platform/core-data/ops/backup/backup.sh >> /var/log/estin-backup-cron.log 2>&1
```

`/etc/estin/backup.env` (hors dépôt, permissions `600`, propriétaire `estin`) :

```bash
DATABASE_URL='postgresql://estin:<mot_de_passe_staging>@postgres:5432/estin?schema=core_data'
BACKUP_DIR='/var/backups/estin'
BACKUP_SCHEMAS='core_data'
BACKUP_RETENTION_DAILY=7
BACKUP_RETENTION_WEEKLY=4
BACKUP_PASSPHRASE_FILE='/run/secrets/estin_backup_passphrase'
BACKUP_LOG_DIR='/var/backups/estin/logs'
BACKUP_ALERT_WEBHOOK_URL='https://alertes.exemple.invalid/webhook/sauvegarde-estin'
```

**Avant chaque migration** (`prisma migrate deploy`), exécuter la sauvegarde puis la migration,
et n'appliquer la migration que si la sauvegarde a réussi (code de sortie 0) :

```bash
set -euo pipefail
. /etc/estin/backup.env
bash /opt/estin/platform/core-data/ops/backup/backup.sh
pnpm --filter @estin/core-data-api db:deploy
```

**Alerte** : en cas d'échec, `backup.sh` appelle automatiquement `notify.sh` (message sur
`stderr`, entrée dans `$BACKUP_LOG_DIR/alerts.log`, POST vers `BACKUP_ALERT_WEBHOOK_URL` si
définie). Le cron doit conserver le code de sortie non nul ; ajouter si besoin une supervision
(lecture des journaux ou sonde sur l'âge du dernier dump dans `$BACKUP_DIR/core_data/`).

## 3. Option B — workflow GitHub Actions planifié (exemple en texte)

Exemple de fichier `.github/workflows/backup-core-data.yml` **à créer par P3** (P2 ne modifie
pas `.github/`). Le job utilise le service PostgreSQL de staging ou une URL fournie en secret,
monte un volume/artefact chiffré, et alerte via webhook. Le fichier est fourni ici uniquement à
titre d'exemple :

```yaml
# EXEMPLE À INTÉGRER PAR P3 — ne pas committer de secret réel.
name: Sauvegarde PostgreSQL core_data

on:
  schedule:
    # Quotidienne à 02h00 UTC (proposition à valider DSI).
    - cron: '0 2 * * *'
  workflow_dispatch:

permissions:
  contents: read

jobs:
  backup:
    name: Sauvegarde et alerte
    runs-on: ubuntu-24.04
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v7

      - name: Préparer la passphrase hors dépôt
        env:
          BACKUP_PASSPHRASE: ${{ secrets.ESTIN_BACKUP_PASSPHRASE }}
        run: |
          set -euo pipefail
          install -d -m 700 /tmp/estin-secrets
          printf '%s\n' "$BACKUP_PASSPHRASE" > /tmp/estin-secrets/passphrase
          chmod 600 /tmp/estin-secrets/passphrase

      - name: Sauvegarder core_data
        env:
          DATABASE_URL: ${{ secrets.ESTIN_BACKUP_DATABASE_URL }}
          BACKUP_DIR: /var/backups/estin
          BACKUP_SCHEMAS: core_data
          BACKUP_RETENTION_DAILY: '7'
          BACKUP_RETENTION_WEEKLY: '4'
          BACKUP_PASSPHRASE_FILE: /tmp/estin-secrets/passphrase
          BACKUP_LOG_DIR: /var/backups/estin/logs
          BACKUP_ALERT_WEBHOOK_URL: ${{ secrets.ESTIN_BACKUP_WEBHOOK_URL }}
        run: |
          set -euo pipefail
          install -d -m 700 "$BACKUP_DIR"
          bash platform/core-data/ops/backup/backup.sh

      - name: Nettoyer les secrets temporaires
        if: always()
        run: rm -rf /tmp/estin-secrets

      - name: Alerter en cas d'échec du job
        if: failure()
        env:
          BACKUP_ALERT_WEBHOOK_URL: ${{ secrets.ESTIN_BACKUP_WEBHOOK_URL }}
          BACKUP_LOG_DIR: /var/backups/estin/logs
        run: |
          bash platform/core-data/ops/backup/notify.sh \
            "Échec du workflow de sauvegarde" \
            "Le job de sauvegarde core_data a échoué sur GitHub Actions."
```

Notes pour P3 :

- Sur un runner GitHub hébergé, le disque est éphémère : `BACKUP_DIR` doit pointer vers un
  stockage persistant (volume monté, stockage objet via étape dédiée ou runner auto-hébergé avec
  volume). Sinon la sauvegarde n'est pas conservée.
- Pour tester avant mise en production : déclencher `workflow_dispatch`, vérifier un dump et son
  `.sha256`, puis rejouer `bash platform/core-data/ops/backup/test-restore.sh` dans un job de
  vérification (conteneur jetable `estin-backup-test`, port libre).
- Ne jamais exposer `secrets.ESTIN_BACKUP_*` dans les journaux ; `notify.sh` n'affiche jamais
  l'URL du webhook ni la passphrase.

## 4. Demande à P3 (tracée dans `docs/coordination/interfaces.md`)

1. Choisir l'option (cron ou workflow GitHub Actions) et l'intégrer sur **staging**, en lien
   avec l'issue #27 (« déployé sur staging »).
2. Fournir `BACKUP_DIR` persistant hors dépôt et les secrets (`DATABASE_URL`, passphrase,
   webhook d'alerte) via le coffre/secrets de l'infrastructure.
3. Planifier la sauvegarde quotidienne (02 h 00 UTC proposé) et le dump pré-migration avant
   chaque `prisma migrate deploy`.
4. Brancher l'alerte sur le canal DSI et vérifier qu'un échec simulé déclenche bien
   `notify.sh` (journal + webhook).
5. Faire valider par la DSI les propositions de l'ADR-0012 (RPO, RTO, rétention, chiffrement,
   emplacement hors site).
