# ADR-0011 - Notifications in-app et fichiers

- **Statut** : Proposé
- **Date** : 2026-12-23
- **Proposé par** : P2 - Noyau de données (lot 3)
- **Équipes impactées** : P2 (service du référentiel), lot 1 du Sprint 2 (éditeur du contrat),
  scolarité / stages / PFE (destinataires des notifications, déposants de fichiers), P3
  (hébergement du stockage, SMTP réel), P1 (rôles et claims du jeton)

## Contexte

Le lot 1 a livré l'écriture du référentiel, le lot 2 l'import CSV. La charte de P2 prévoit encore
deux services transverses : **notifier** les comptes de la plateforme (rappel d'échéance, résultat
de stage, décision de PFE) et **stocker des fichiers** (justificatifs, rapports, attestations).

Ces deux services partagent les mêmes exigences que le reste du noyau :

- tout passe par l'API `/api/v1/core-data/…`, sous contrat OpenAPI v1.0.0, sans accès direct aux
  tables ni au stockage ;
- les rôles de P1 gouvernent la portée (un compte ne lit que ses notifications, un fichier n'est lu
  que par son déposant et `administration`) ;
- aucune donnée réelle n'est acceptée (loi 18-07) : fixtures et exemples fictifs ;
- le socle reste minimal : pas de dépendance npm nouvelle, pas de SMTP réel, pas de stockage objet.

Le lot 3 est par ailleurs garant de la **conformité** du contrat v1.0.0 et de la non-régression des
tests existants.

## Options envisagées

### Notifications

1. **E-mail uniquement** - couvre l'extérieur de la plateforme, mais suppose un SMTP réel, un
   gabarit de courrier et une politique d'envoi, tous hors du périmètre de P2. Rejeté pour ce lot.
2. **Notifications in-app en base + envoi e-mail synchrone** - bloque la requête sur l'envoi du
   courrier, fragile et lent. Rejeté.
3. **Notifications in-app en base + file d'attente (outbox) + transport différé** - la création
   d'une notification ne bloque jamais ; un transport console (SMTP réel hors périmètre) est
   substituable. **Retenu.**

### Fichiers

1. **Contenu binaire en base (BYTEA)** - simple, mais alourdit PostgreSQL et les sauvegardes,
   inadapté à des fichiers de plusieurs mégaoctets. Rejeté.
2. **Stockage objet (S3/GCS)** - robuste en production, mais suppose une brique d'hébergement P3
   absente aujourd'hui. Différé.
3. **Métadonnées en base, contenu sur disque local (`CORE_DATA_FILES_DIR`)** - conforme au socle
   minimal, aucune dépendance, remplaçable par un stockage objet ultérieurement. **Retenu.**

## Décision

### Notifications in-app (v1.0.0)

| Méthode | Chemin | Rôle | Réponse |
|---|---|---|---|
| `GET` | `/api/v1/core-data/notifications` | tout compte authentifié (les siennes) | `200` + page |
| `PATCH` | `/api/v1/core-data/notifications/{notificationId}/read` | destinataire | `200` |
| `POST` | `/api/v1/core-data/notifications` | `teacher`, `department-head`, `administration` | `201` |

- Modèle `Notification` : `id` (`not-NNNN`), `recipientId`, `senderId`, `type`, `title`, `body`,
  `metadata` (JSONB), `readAt`, `createdAt` ; index `(recipient_id, read_at)`. `recipientId` et
  `senderId` sont des identifiants opaques du référentiel (ADR-0004), sans clé étrangère, car les
  comptes sont répartis entre `students`, `teachers` et l'administration (sans table).
- Portée : `administration` notifie tout destinataire ; `teacher` et `department-head` ne notifient
  que les destinataires de leur département (le département d'un étudiant est celui de son
  inscription de l'année en cours). Un destinataire inconnu est un `422`, un destinataire hors
  périmètre un `403`.
- Isolation : un compte ne lit que ses notifications ; marquer comme lu est idempotent et `404`
  pour une notification inconnue ou d'un autre compte.
- E-mail différé : table `email_outbox` (file d'attente) + interface `EmailTransport` avec une
  implémentation **console** (aucune dépendance). Le SMTP réel est hors périmètre.

### Fichiers (v1.0.0)

| Méthode | Chemin | Rôle | Réponse |
|---|---|---|---|
| `POST` | `/api/v1/core-data/files` | tout compte authentifié | `201` |
| `GET` | `/api/v1/core-data/files/{fileId}` | propriétaire ou `administration` | `200` |
| `GET` | `/api/v1/core-data/files/{fileId}/content` | propriétaire ou `administration` | `200` binaire |
| `DELETE` | `/api/v1/core-data/files/{fileId}` | propriétaire ou `administration` | `204` |

- Modèle `FileObject` : `id` (`fil-NNNN`), `ownerId`, `fileName`, `mimeType`, `size`, `sha256`,
  `storageKey`, `createdAt`, `deletedAt`. `storageKey` et `deletedAt` restent internes (jamais
  exposés).
- Le corps de dépôt est du JSON `{ fileName, mimeType, contentBase64 }` (5 Mo décodés au plus ;
  types `pdf`, `png`, `jpeg`, `docx`, `txt`). Le nom est **nettoyé** (dernier segment du chemin,
  segments `.`/`..` retirés) pour empêcher toute traversée ; le contenu est stocké hors dépôt sous
  `CORE_DATA_FILES_DIR/<fil-NNNN>` (dossier temporaire système `estin-core-data-files` par défaut,
  volume dédié en dev/staging), en écriture atomique, jamais dans la base. Le dossier est nettoyé
  si la création de la ligne échoue.
- Suppression **logique** (`deletedAt`) : le fichier n'est plus servi ensuite (`404`). Le contenu
  physique n'est pas effacé dans ce lot.

### Contrat

Le lot 1 est **seul éditeur** du contrat. Les schémas et opérations `Notification`, `NotificationPage`,
`NotificationCreate`, `FileObject`, `FileCreate`, `FileMimeType` figurent déjà dans
`platform/core-data/contracts/source/referentiel.openapi.yaml` (v1.0.0) et dans les types générés ;
le lot 3 n'édite ni la source ni les fichiers générés. Les types sont réexportés par
`@estin/core-data-contracts`.

## Conséquences

- Une migration additive crée les tables `core_data.notifications`, `core_data.files` et
  `core_data.email_outbox`, ainsi que les séquences `not-NNNN`, `fil-NNNN` et `eml-NNNN` ; aucune
  table existante n'est modifiée.
- Le dossier `CORE_DATA_FILES_DIR` est hors dépôt par défaut (dossier temporaire système) ; un
  volume dédié est monté en dev/staging. `platform/core-data/storage/` reste ignoré si ce dossier
  est configuré dans le dépôt en développement.
- Le corps JSON du service est relevé à 8 Mo (le dépôt d'un fichier de 5 Mo encode ~6,7 Mo en
  base64), limite locale à `@estin/core-data-api` (main.ts et test-app), pas une décision P3.
- Chaque opération a un test de conformité AJV et un test de rôle ; les 143 tests existants et les
  13 réponses golden restent verts (aucun test affaibli).
- L'ADR reste `Proposé` jusqu'à la revue de sprint et à la validation du comité d'architecture.
