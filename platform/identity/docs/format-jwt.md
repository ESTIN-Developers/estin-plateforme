# Format du jeton d'accès (JWT)

- **Statut** : brouillon publié (v1 dès validation du comité)
- **Version** : 0.1 (Sprint 0)
- **Contrat machine** : [`contracts/jwt-claims.schema.json`](../contracts/jwt-claims.schema.json) (JSON Schema 2020-12)
- **Exemple** : [`contracts/exemple-jeton-decode.json`](../contracts/exemple-jeton-decode.json)
- **Décision associée** : [ADR-0003](../../../docs/adr/0003-claims-du-jeton.md) (Proposé)

Le jeton d'accès est émis par Keycloak (realm `estin`) et envoyé à chaque appel d'API :

```http
GET /api/v1/core-data/students/etu-0001 HTTP/1.1
Authorization: Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...
```

Les modules **ne décodent pas le jeton eux-mêmes** : la bibliothèque `@estin/identity-auth` (P1)
vérifie la signature et expose l'utilisateur courant. Ce document dit ce qu'elle contient.

## 1. Claims applicatifs — ceux que vous utilisez

| Claim | Type | Toujours présent | Exemple | Usage |
|---|---|---|---|---|
| `person_id` | chaîne | oui | `"etu-0083"` | **Identifiant de la personne.** Même valeur que l'identifiant du référentiel P2. Clé à stocker dans vos tables (ex. `author_id`). |
| `roles` | tableau de chaînes | non : absent si la personne n'a aucun rôle (la bibliothèque le traite comme `[]`) | `["teacher", "department-head"]` | Contrôle d'accès. Valeurs : `student`, `teacher`, `administration`, `department-head`. |
| `department_id` | chaîne | non | `"dep-0002"` | Département de rattachement (identifiant du référentiel P2 : `dep-0001`, `dep-0002`, `dep-0003`…). Absent pour l'administration (transverse). |
| `preferred_username` | chaîne | oui | `"etu-0083"` | Identifiant de connexion ; égal à `person_id`. |
| `name` | chaîne | oui | `"Karim Ouali"` | Affichage uniquement. |
| `given_name`, `family_name` | chaîne | oui | `"Karim"`, `"Ouali"` | Affichage uniquement. |
| `email` | chaîne | oui | `"etu-0083@estin.dz"` | Adresse de connexion, **toujours `@estin.dz`** (A1-01). Affichage uniquement : ne pas l'utiliser comme clé. |

Sens de `department_id` selon le rôle :

| Rôle | `department_id` |
|---|---|
| `student` | département de la formation suivie |
| `teacher` | département de rattachement |
| `department-head` | département **dirigé** (le même que celui de rattachement) |
| `administration` seul | absent |

## 2. Claims standard — vérifiés par la bibliothèque

| Claim | Valeur en développement | Vérification |
|---|---|---|
| `iss` | `http://localhost:8080/realms/estin` | égal à l'émetteur configuré (`IDENTITY_ISSUER_URL`) |
| `aud` | contient `"estin-api"` | obligatoire, sinon 401 |
| `exp`, `iat` | horodatages Unix | jeton expiré → 401 ; tolérance d'horloge 30 s |
| `sub` | UUID Keycloak | **opaque** : ne pas le stocker, il change si le realm est réimporté. Utiliser `person_id`. |
| `azp` | `estin-shell` ou `estin-dev-cli` | informatif |
| `typ` | `"Bearer"` | doit valoir `Bearer` (refuse les jetons d'identité et de rafraîchissement) |

Signature : `RS256`. Clés publiques : `{iss}/protocol/openid-connect/certs` (JWKS, mises en cache).

Durée de vie du jeton d'accès : **5 min** (depuis A1-01, développement compris). La coque
renouvelle le jeton avec le jeton de rafraîchissement ; un module ne gère jamais ce cycle.

## 3. Claims à ignorer

Keycloak ajoute d'autres champs (`realm_access`, `resource_access`, `scope`, `sid`, `session_state`,
`acr`, `allowed-origins`…). **Ils ne font pas partie du contrat** : ne pas s'en servir, ils peuvent
changer sans préavis. Seul `roles` fait foi pour les rôles.

## 4. Exemple de jeton décodé (chef de département)

En-tête :

```json
{ "alg": "RS256", "typ": "JWT", "kid": "dev-kid-exemple" }
```

Charge utile (champs contractuels en tête) :

```json
{
  "person_id": "ens-0009",
  "roles": ["teacher", "department-head"],
  "department_id": "dep-0002",
  "preferred_username": "ens-0009",
  "name": "Idir Saidi",
  "given_name": "Idir",
  "family_name": "Saidi",
  "email": "ens-0009@estin.dz",
  "email_verified": true,
  "iss": "http://localhost:8080/realms/estin",
  "aud": ["estin-api", "account"],
  "sub": "3f0c2a4e-8b1d-4c7a-9e55-0d6b7a1f2c90",
  "azp": "estin-shell",
  "typ": "Bearer",
  "iat": 1793268000,
  "exp": 1793268300,
  "jti": "b7e1c2d4-0a9f-4e3b-8c61-5f2d9a7e4b10",
  "scope": "openid profile email"
}
```

Côté module, avec [`@estin/identity-auth`](../auth/README.md) :

```ts
@Get('my-courses')
@Roles('teacher', 'department-head')
findMine(@CurrentUser() user: AuthenticatedUser) {
  // user.personId === 'ens-0009', user.roles, user.departmentId === 'dep-0002'
  return this.courses.findByTeacher(user.personId);
}
```

## 5. Erreurs d'authentification

Au format commun `{ code, message, detail }` (schéma publié par P3). Codes réservés à P1 :

| HTTP | `code` | Cas |
|---|---|---|
| 401 | `AUTH_TOKEN_MISSING` | pas d'en-tête `Authorization: Bearer` |
| 401 | `AUTH_TOKEN_INVALID` | signature, émetteur, audience ou `typ` invalides |
| 401 | `AUTH_TOKEN_EXPIRED` | `exp` dépassé |
| 403 | `AUTH_FORBIDDEN` | jeton valide mais aucun rôle autorisé, ou hors portée |

```json
{ "code": "AUTH_FORBIDDEN", "message": "Accès refusé : rôle insuffisant.", "detail": { "requiredRoles": ["administration"] } }
```

Le `detail` ne révèle jamais le contenu du jeton.

## 6. Évolution

- Ajouter un claim optionnel : non cassant (note de version + annonce au Scrum of Scrums).
- Renommer, retirer ou changer le type d'un claim : cassant → comité, ADR, préavis d'un sprint.
