# `@estin/identity-accounts`

Gestion des comptes par un administrateur (A1-02) et journal d'audit persistant et
consultable (A1-06), pour NestJS (P1 — Identité et accès).

- `GET/POST /api/v1/identity/accounts`, `GET/PATCH /api/v1/identity/accounts/{personId}` —
  adossés à l'API d'administration de Keycloak, réservés au rôle `administration`.
- `GET /api/v1/identity/audit-events` — journal d'audit des actions sensibles, lecture seule,
  réservé au rôle `administration`. Guide complet : [docs/A1-audit.md](../docs/A1-audit.md).
- `@estin/identity-accounts/testing` : `InMemoryAccountDirectory`, `InMemoryAuditStore`.

Contrat OpenAPI : [identity.openapi.yaml](../contracts/identity.openapi.yaml) (0.7.0).

## Application hôte (P3)

```ts
import { IdentityAccountsModule } from '@estin/identity-accounts';

IdentityAccountsModule.forRoot({
  auditDatabaseUrl: process.env.IDENTITY_AUDIT_DATABASE_URL, // A1-06, voir ci-dessous
});
```

Sans `auditDatabaseUrl` ni `auditStore`, les actions sont journalisées dans les logs
applicatifs (`[IdentityAccountsAudit]`, JSON) et `GET /identity/audit-events` répond 503.

## Le journal d'audit (A1-06)

Chaque création, modification, désactivation, réactivation ou remplacement de rôles réussi
écrit **exactement une entrée** (`actor`, `target`, `changes` avant → après en liste blanche, `occurredAt`,
`requestId`) dans le schéma PostgreSQL `identity_audit` — jamais de mot de passe. Une
opération sans effet ou refusée n'écrit rien ; si le journal est indisponible, l'action
réussit quand même et l'échec est logué (voir A1-audit §1).

```bash
pnpm --filter @estin/identity-accounts db:deploy    # appliquer les migrations
pnpm --filter @estin/identity-accounts db:validate  # valider le schéma
```

Variable : `IDENTITY_AUDIT_DATABASE_URL` (PostgreSQL existant, schéma `identity_audit`
créé par la migration ; jamais commitée). Le client Prisma est généré par `db:generate`,
dépendance Nx de `build`/`test`/`lint` — il n'est pas commité.

Exemple pour une équipe métier (démonstration en staging) :

```bash
# En tant qu'administrateur (adm-0001) : désactiver un compte fictif…
curl -X PATCH …/api/v1/identity/accounts/etu-0083 \
  -H "Authorization: Bearer $JETON_ADMIN" -H 'Content-Type: application/json' \
  -d '{"enabled": false}'
# …puis retrouver l'entrée correspondante, et elle seule :
curl '…/api/v1/identity/audit-events?target=etu-0083&action=account.deactivated' \
  -H "Authorization: Bearer $JETON_ADMIN"
```

## Tests

```bash
pnpm nx run-many -t lint test build -p @estin/identity-accounts
```
