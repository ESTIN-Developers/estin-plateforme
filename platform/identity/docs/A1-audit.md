# A1-06 — Journal d'audit des comptes

Traçabilité des actions sensibles d'administration des comptes (A1-02), consultable par le
responsable sécurité. Contrat : [`identity.openapi.yaml`](../contracts/identity.openapi.yaml)
(0.5.0, tag `audit`) ; code : [`@estin/identity-accounts`](../accounts/).

## 1. Principe

Chaque action sensible **réussie** produit **exactement une entrée** persistée : qui
(`actor`), quoi (`action` + `target`), quand (`occurredAt`), avec quel résultat si échec de
journalisation — l'action elle-même n'échoue jamais parce que le journal est indisponible
(comportement hérité d'A1-02, journalisé en erreur dans les logs applicatifs).

| Action | Déclenchée par |
|---|---|
| `account.created` | `POST /api/v1/identity/accounts` |
| `account.updated` | `PATCH …/{personId}` avec un changement effectif (nom, adresse, rôle principal) |
| `account.deactivated` | `PATCH …/{personId}` avec `enabled: false` |
| `account.reactivated` | `PATCH …/{personId}` avec `enabled: true` |

Une modification sans effet (diff vide), une opération refusée (401/403/404/409/422) ou un
échec de l'annuaire ne produisent **aucune entrée**. `account.roles_replaced` (A1-03) suivra
le même contrat dès sa fusion dans `main` : l'union `AccountAuditAction` s'étend d'un membre,
le magasin n'a pas à changer. La réinitialisation de mot de passe par courriel (A1-04) passe
par le flux natif Keycloak : aucun appel P1, donc aucune entrée — elle relèverait d'un
écouteur d'événements Keycloak, hors périmètre de cette issue.

## 2. Modèle et stockage

Schéma PostgreSQL dédié **`identity_audit`**, une ligne par entrée, **append-only** (aucune
API d'écriture, de modification ou de suppression ; pas de clé étrangère — les personnes
relèvent de P2, les comptes de Keycloak, seuls leurs identifiants fictifs sont recopiés) :

| Colonne | Contenu |
|---|---|
| `id` | UUID généré par la base |
| `action` | `account.created` \| `account.updated` \| `account.deactivated` \| `account.reactivated` |
| `actor` | `person_id` de l'administrateur auteur |
| `target` | `person_id` du compte concerné |
| `changes` | JSONB : champs modifiés en `{ "champ": { "from": …, "to": … } }`, **liste blanche** (`firstName`, `lastName`, `email`, `role`, `enabled`, `departmentId`) |
| `request_id` | `X-Request-Id` de la requête, si elle en avait un |
| `occurred_at` | Horodatage de l'action |

**Aucun secret, jamais** : ni mot de passe, ni mot de passe provisoire, ni jeton, ni secret
client. Un test d'intégration vérifie qu'aucune de ces chaînes n'apparaît dans le journal ni
dans la réponse de consultation, y compris après une création de compte.

## 3. Consultation

```
GET /api/v1/identity/audit-events?actor=adm-0001&action=account.deactivated&from=2026-12-01T00:00:00Z&page=1&pageSize=20
```

- Réservé au rôle **`administration`** (`ACCOUNT_MANAGER_ROLES`) : 401 sans jeton,
  403 `AUTH_FORBIDDEN` sinon. Les entrées sont renvoyées **plus récent d'abord**, paginées
  comme les comptes (`items`, `page`, `pageSize` ≤ 100, `total`).
- Filtres : `actor`, `target` (identifiants `etu-…`/`ens-…`/`adm-…`/`tst-…`), `action`,
  bornes incluses `from`/`to` (ISO 8601, `from` ≤ `to`). Paramètre inconnu ou invalide → 422.
- Sans magasin persistant branché dans l'application hôte, l'endpoint répond
  **503 `SERVICE_UNAVAILABLE`** (`detail.dependency: "audit"`) plutôt qu'une page vide.

Exemple (sortie réelle d'un test d'intégration, magasin en mémoire) :

```json
{
  "items": [{
    "id": "audit-0001",
    "action": "account.deactivated",
    "actor": "adm-0001",
    "target": "etu-0083",
    "changes": { "enabled": { "from": true, "to": false } },
    "occurredAt": "2026-12-24T10:12:03.120Z",
    "requestId": "9f1c…"
  }],
  "page": 1, "pageSize": 20, "total": 1
}
```

En production l'`id` est un UUID ; `audit-0001`… est le format du magasin de test.

## 4. Branchement (application hôte, P3)

Par défaut, le module journalise dans les logs applicatifs (`[IdentityAccountsAudit]`) et
l'endpoint de consultation répond 503. Pour persister et consulter (schéma `identity_audit`
sur le PostgreSQL existant, variable jamais commitée) :

```ts
import { IdentityAccountsModule } from '@estin/identity-accounts';

IdentityAccountsModule.forRoot({
  auditDatabaseUrl: process.env.IDENTITY_AUDIT_DATABASE_URL, // ou la variable seule
});
```

```bash
pnpm --filter @estin/identity-accounts db:deploy   # migrations, base vide comprise
```

Sans option explicite, `IDENTITY_AUDIT_DATABASE_URL` de l'environnement suffit.
`InMemoryAuditStore` (`@estin/identity-accounts/testing`) sert les tests et maquettes ; un
magasin maison peut être injecté via `forRoot({ auditStore })` (il devient aussi le sink,
sauf sink explicite).

## 5. Hors périmètre v1

Page d'administration (UI), journalisation des tentatives refusées, politique de rétention,
export, et audit du flux Keycloak natif de réinitialisation (voir §1) : issues séparées.
