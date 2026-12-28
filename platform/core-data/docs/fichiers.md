# Service de stockage de fichiers (P2)

- **Statut** : livré au Sprint 3 (lot 1 P2)
- **Contrat** : `platform/core-data/contracts/source/referentiel.openapi.yaml` (v1.0.0)
- **Rôle** : tout compte authentifié pour le dépôt ; propriétaire ou `administration` pour la
  lecture et la suppression logique
- **Stockage** : contenu hors dépôt, dans le dossier `CORE_DATA_FILES_DIR`

## Endpoints

| Méthode | Chemin | Réponse | Effet |
|---|---|---|---|
| `POST` | `/api/v1/core-data/files` | `201` + `Location` + `FileObject` | dépose un fichier encodé en base64 |
| `GET` | `/api/v1/core-data/files/{fileId}` | `200` + `FileObject` | métadonnées du fichier |
| `GET` | `/api/v1/core-data/files/{fileId}/content` | `200` + flux binaire | télécharge le contenu |
| `DELETE` | `/api/v1/core-data/files/{fileId}` | `204` | suppression logique (`deletedAt`) |

Identifiants : `fil-NNNN`, attribués par la séquence PostgreSQL `core_data.file_id_seq`.

## Dépôt

```json
{
  "fileName": "convention.pdf",
  "mimeType": "application/pdf",
  "contentBase64": "JVBERi0xLjQK..."
}
```

- `fileName` : 1 à 255 caractères ; le chemin est retiré (`../dossier/note.txt` → `note.txt`).
- `mimeType` : `application/pdf`, `image/png`, `image/jpeg`,
  `application/vnd.openxmlformats-officedocument.wordprocessingml.document` ou `text/plain`.
- `contentBase64` : base64 standard valide ; **5 Mo au plus** une fois décodé.
- Le corps JSON est limité à 8 Mo par le parseur du service (5 Mo décodés + base64).

Réponse `FileObject` :

```json
{
  "id": "fil-0001",
  "ownerId": "etu-0083",
  "fileName": "convention.pdf",
  "mimeType": "application/pdf",
  "size": 12345,
  "sha256": "…64 caractères hexadécimaux…",
  "createdAt": "2026-12-23T09:00:00.000Z"
}
```

## Accès

- Tous les rôles P1 (`student`, `teacher`, `administration`, `department-head`) peuvent déposer.
- La lecture des métadonnées, le téléchargement et la suppression sont réservés au **propriétaire**
  et à `administration` ; les autres rôles reçoivent `403 AUTH_FORBIDDEN`.
- Un fichier supprimé logiquement n'est plus lisible : `404 RESOURCE_NOT_FOUND`.
- Sans jeton : `401 AUTH_TOKEN_MISSING`.
- Identifiant mal formé : `422 VALIDATION_FAILED` ; fichier inconnu : `404`.

## Stockage physique

- Le contenu n'est **jamais** stocké en base ni dans le dépôt.
- Le service écrit dans `CORE_DATA_FILES_DIR` (variable d'environnement).
- Par défaut : dossier temporaire du système (`estin-core-data-files`).
- En dev/staging, P3 monte un volume dédié et positionne `CORE_DATA_FILES_DIR`.
- La clé de stockage est l'identifiant `fil-NNNN` ; aucun nom fourni par l'utilisateur n'est
  utilisé comme chemin.
- L'écriture est atomique (fichier temporaire puis renommage) ; en cas d'échec de création en
  base, le contenu écrit est supprimé.

## Migration et audit

- Migration additive `20261222120000_notifications_files` (partagée avec les notifications et
  l'e-mail différé) : table `core_data.files` avec `storage_key`, séquence
  `core_data.file_id_seq`, index sur `owner_id`.
- La suppression est logique : la ligne reste présente avec `deleted_at` renseigné.
- Aucune donnée réelle : les tests utilisent des contenus fictifs et un dossier temporaire.
