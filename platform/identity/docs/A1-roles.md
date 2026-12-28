# A1-03 — Attribution des rôles et permissions

- **Propriétaire** : P1 — Identité et accès
- **Story** : A1-03 « En tant qu'administrateur, je veux attribuer des rôles et des permissions afin de contrôler l'accès aux fonctionnalités »
- **Contrats** : [identity.openapi.yaml](../contracts/identity.openapi.yaml), [roles.json](../contracts/roles.json)
- **Décisions** : [ADR-0003](../../../docs/adr/0003-claims-du-jeton.md), [ADR-0006](../../../docs/adr/0006-gestion-des-comptes.md) (Proposés)

## 1. Modèle retenu

- **Rôles** : les quatre rôles du contrat (`student`, `teacher`, `administration`, `department-head`).
  Aucun rôle personnalisé.
- **Permissions** : elles ne sont **jamais stockées sur un compte** ni portées par le jeton. Elles
  sont déduites du ou des rôles dans le catalogue unique
  [`@estin/identity-core`](../core/src/role-catalog.ts) et publiées dans `contracts/roles.json`.
  « Attribuer des permissions » signifie donc attribuer les rôles qui les accordent.
- **Source de vérité** : Keycloak reste la source des comptes et des attributions (mappings du client
  `estin-api`). Aucune table P1.
- **Départements** : P2 est la seule source du rattachement d'une personne et du chef désigné
  (`headTeacherId`). P1 ne lit pas les fichiers de données de P2.

## 2. API

| Méthode et chemin (`/api/v1`) | Rôles autorisés | Effet |
|---|---|---|
| `GET /identity/roles` | `administration` | Catalogue des quatre rôles, libellés, descriptions, permissions et portées |
| `GET /identity/accounts/{personId}/roles` | `administration` ; `department-head` pour son propre département | Rôles effectifs `{ personId, roles }` |
| `PUT /identity/accounts/{personId}/roles` | `administration` | Remplacement complet des rôles applicatifs du compte |

Le remplacement `PUT` :

- accepte `{ "roles": [...] }`, y compris un tableau vide ; doublons ignorés ; réponse dans l'ordre
  canonique (`student`, `teacher`, `administration`, `department-head`) ;
- exige `teacher` avec `department-head` (`422 IDENTITY_ROLE_COMBINATION_INVALID`) ;
- vérifie auprès de P2 que la personne est bien `headTeacherId` de son département avant d'accorder
  `department-head` (`422 IDENTITY_HEAD_MISMATCH`), et échoue fermé (`503 detail.dependency =
  "core-data"`) si P2 est indisponible ;
- refuse l'auto-retrait d'`administration` (`409 IDENTITY_ACCOUNT_SELF_DEMOTION`) et le retrait du
  dernier administrateur actif (`409 IDENTITY_LAST_ADMIN`) ;
- ne modifie rien si la demande est invalide (`422 VALIDATION_FAILED`) ;
- est idempotent : sans changement effectif, aucune écriture Keycloak, aucune fin de session, aucun
  événement d'audit ;
- en cas de changement effectif : remplace les seuls rôles applicatifs du client `estin-api` (les
  autres mappings sont conservés), ferme toutes les sessions du compte et journalise
  `account.roles_replaced` (auteur, cible, avant/après, date, `X-Request-Id`).

> Un jeton d'accès déjà émis reste valable jusqu'à son expiration (5 minutes au plus) même après un
> retrait de rôle : la fermeture des sessions invalide immédiatement les jetons de rafraîchissement.
> Une révocation immédiate nécessiterait un autre modèle d'architecture (non retenu ici).

## 3. Compatibilité avec A1-02

`PATCH /identity/accounts/{personId}` reste accepté pour les clients existants. Son champ `role`
passe désormais par le même service d'attribution :

- `department-head` reste attribué et `teacher` est conservé ;
- l'auto-rétrogradation et la protection du dernier administrateur actif s'appliquent aussi ;
- l'interface d'administration n'utilise plus ce champ : elle envoie le remplacement complet via
  `PUT …/roles`.

## 4. Configuration

| Variable | Défaut | Rôle |
|---|---|---|
| `IDENTITY_ADMIN_CLIENT_ID`, `IDENTITY_ADMIN_CLIENT_SECRET` | `estin-identity-admin`, aucun | Compte de service Keycloak (droits `view-users`, `query-users`, `manage-users`, `view-clients`, `query-clients`) |
| `CORE_DATA_API_URL` | `http://localhost:4011/api/v1` | Base de l'API P2 du référentiel (maquette de données en développement) |

Le jeton Bearer de l'appelant est relayé à P2 pour les contrôles de département ; il n'est jamais
journalisé. Sans secret Keycloak ou si P2 est injoignable, les opérations concernées répondent
`503 SERVICE_UNAVAILABLE` au format commun.

## 5. Interface d'administration

Dans `@estin/identity-web/admin`, la page `/administration/comptes/[personId]` affiche un formulaire
« Rôles et permissions » avec les quatre rôles et leur description. Les permissions sont présentées
comme déduites des rôles ; le formulaire appelle l'action serveur qui envoie
`PUT /identity/accounts/{personId}/roles` (le jeton reste sur le serveur). Les messages d'erreur de
l'API (409, 422, 503) sont affichés en français.

## 6. Tests et exemple

```bash
(cd platform/identity/core && pnpm test)      # catalogue et alignement contracts/roles.json
(cd platform/identity/accounts && pnpm test) # API rôles, validation, faux Keycloak, P2 factice
(cd platform/identity/web && pnpm test)      # actions serveur et formulaire de rôles
```

Exemple avec un jeton administrateur :

```bash
curl -H "Authorization: Bearer $ADMIN" http://localhost:3333/api/v1/identity/roles
curl -H "Authorization: Bearer $ADMIN" http://localhost:3333/api/v1/identity/accounts/ens-0010/roles
curl -X PUT -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' \
  -d '{"roles":["teacher"]}' http://localhost:3333/api/v1/identity/accounts/ens-0010/roles
```

## 7. Limites connues

- Le verrou de sérialisation des mutations de rôles est en mémoire (une instance d'API). Avec
  plusieurs instances, la protection « dernier administrateur actif » devra être coordonnée
  (verrou partagé ou contrainte en base) ; à traiter si le déploiement passe en multi-instances.
- Les attributions Keycloak et la fermeture de session sont deux appels distincts : en cas d'échec
  du second, l'API répond `503` et l'état des rôles peut déjà avoir changé ; répéter la requête est
  sûr et converge.
- Les droits réels du compte de service Keycloak restent à vérifier sur un Keycloak 26.x réel
  (même limite qu'A1-02).
- Si P2 change le chef d'un département après l'attribution, le rôle n'est pas retiré
  automatiquement ; un administrateur doit le remplacer via `PUT …/roles`.
