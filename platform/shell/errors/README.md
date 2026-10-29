# Format d'erreur commun — `@estin/shell-errors`

- **Propriétaire** : P3 — Coque et DevOps (codes `AUTH_*` : P1)
- **Statut** : Brouillon publié (Sprint 0) — v1, stable après validation du comité
- **Contrat machine** : [`error.schema.json`](error.schema.json) (JSON Schema 2020-12)
- **Catalogue** : [`catalogue.json`](catalogue.json) (copie de [`src/catalogue.ts`](src/catalogue.ts))
- **Exemples** : [`examples/`](examples/) — tous validés contre le schéma par les tests

Toute réponse 4xx ou 5xx d'une API `/api/v1/…` a ce corps, en `application/json` :

```json
{
  "code": "VALIDATION_FAILED",
  "message": "La requête contient des champs invalides.",
  "detail": {
    "fields": [
      { "path": "period.start", "rule": "REQUIRED", "message": "La date de début est obligatoire." }
    ],
    "requestId": "c0a8012e-7f3b-4d5a"
  }
}
```

| Champ | Obligatoire | Règle |
|---|---|---|
| `code` | oui | Majuscules, `<DOMAINE>_<CAUSE>` (motif `^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$`). **Le client ne s'appuie que sur lui.** Stable : le changer est cassant. |
| `message` | oui | Français, affichable à l'utilisateur final. Ni trace technique, ni donnée personnelle, ni secret. |
| `detail` | non | Forme fixée par le code : `fields` pour `VALIDATION_FAILED`, `requestId` seul pour `INTERNAL_ERROR`, objet documenté dans le contrat OpenAPI du module sinon. |

Aucun autre champ n'est admis (`additionalProperties: false`) : pas de `stack`, pas de `error`.

## Catalogue des codes génériques

| HTTP | `code` | Quand | Propriétaire |
|---|---|---|---|
| 400 | `REQUEST_MALFORMED` | JSON illisible, paramètre impossible à interpréter | P3 |
| 401 | `AUTH_TOKEN_MISSING` | pas d'en-tête `Authorization: Bearer` | P1 |
| 401 | `AUTH_TOKEN_INVALID` | signature, émetteur, audience ou type invalides | P1 |
| 401 | `AUTH_TOKEN_EXPIRED` | jeton expiré | P1 |
| 403 | `AUTH_FORBIDDEN` | rôle insuffisant (fermé par défaut) ou hors portée | P1 |
| 404 | `RESOURCE_NOT_FOUND` | identifiant inconnu | P3 |
| 404 | `ROUTE_NOT_FOUND` | aucune route sous `/api/` (produit par la coque) | P3 |
| 409 | `RESOURCE_CONFLICT` | doublon, modification concurrente, transition interdite | P3 |
| 413 | `PAYLOAD_TOO_LARGE` | corps ou fichier trop volumineux | P3 |
| 422 | `VALIDATION_FAILED` | contenu non conforme ; `detail.fields` obligatoire | P3 |
| 429 | `RATE_LIMITED` | limite de débit | P3 |
| 500 | `INTERNAL_ERROR` | toute exception imprévue ; `detail.requestId` seul | P3 |
| 503 | `SERVICE_UNAVAILABLE` | une dépendance ne répond pas | P3 |

Règles de `detail.fields[].rule` : `REQUIRED`, `TYPE`, `FORMAT`, `MIN_LENGTH`, `MAX_LENGTH`,
`MINIMUM`, `MAXIMUM`, `NOT_ALLOWED`, ou une règle métier en majuscules.

## Codes propres à un module

Préfixe = identifiant du module en majuscules, tirets remplacés par `_` :
`STAGES_OFFER_EXPIRED`, `EMPLOI_DU_TEMPS_SLOT_TAKEN`. Utiliser `moduleErrorCode('stages', 'OFFER_EXPIRED')`.
Chaque code est documenté dans le contrat OpenAPI du module. Un code générique du catalogue est
toujours préféré quand il suffit.

## Utilisation

**Backend (NestJS)** — le filtre global de la coque produit ce format pour toute exception :

```ts
import { ErrorCode } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';

throw ApiException.fromCatalogue(ErrorCode.RESOURCE_NOT_FOUND, { id: 'off-0042' });
throw new ApiException(422, 'STAGES_OFFER_EXPIRED', "Cette offre n'accepte plus de candidatures.");
```

**Frontend** — `apiGet` / `apiSend` de `@estin/shell-ui` lèvent une `ApiClientError` portant `code`,
`message` et `detail`.

**Contrat OpenAPI** — référencer le schéma :

```yaml
responses:
  '404':
    description: Erreur au format commun.
    content:
      application/json:
        schema: { $ref: '../../../platform/shell/errors/error.schema.json' }
```

**Autres langages / outils** : `@estin/shell-errors/error.schema.json` et `@estin/shell-errors/catalogue.json`.

## Évolution

Ajouter un code au catalogue : non cassant (PR vers P3, note de version). Modifier la forme d'un
`detail` existant, retirer ou renommer un code : cassant (ADR, `/v2`, préavis d'un sprint).
