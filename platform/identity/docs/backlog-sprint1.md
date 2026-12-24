# Backlog du Sprint 1 — connexion, comptes et rôles

- **Statut** : planifié — à confirmer au Sprint Planning (priorités `M` acquises, estimations à faire)
- **Propriétaire** : P1 — Identité et accès
- **Stories** : A1-01, A1-02, A1-03 — priorité **M** (Must), Sprint **S1**
- **Contrats** : format du jeton **inchangé** ([format-jwt.md](format-jwt.md)) ; rôles **inchangés**
  ([roles-et-permissions.md](roles-et-permissions.md)) ; nouveau contrat d'administration des comptes

## 1. Objectif du sprint

Une personne de l'ESTIN se connecte avec son adresse `@estin.dz` et arrive dans son espace avec les
droits de son rôle. L'administration crée, désactive et modifie les comptes, et attribue les rôles
depuis la plateforme — sans passer par la console Keycloak. **Le contrat du jeton ne bouge pas** :
les rôles restent la seule source d'autorisation, les permissions restent documentées hors du jeton
(ADR-0003).

**Démo de fin de sprint** (staging) :

1. l'administration crée le compte d'une personne fictive avec `prenom.nom@etu.estin.dz` et le rôle
   `student` ;
2. la personne se connecte avec cette adresse, sans connaître son identifiant `etu-XXXX`, et voit son
   espace ;
3. l'administration lui retire `student` : l'accès aux routes protégées est refusé ;
4. l'administration la désactive : la connexion est refusée ; la réactivation rétablit l'accès ;
5. aucune étape ne nécessite la console d'administration Keycloak.

**Indicateurs de réussite** : les trois stories acceptées sur staging ; aucune modification du
contrat `jwt-claims` ; aucun secret dans le dépôt ; la matrice des rôles reste la référence.

## 2. Vue d'ensemble

| ID | User story | Priorité | Sprint | Livré par | État |
|---|---|---|---|---|---|
| A1-01 | En tant qu'utilisateur, je veux me connecter avec mon email `@estin.dz` afin d'accéder à mon espace | M | S1 | P1 (realm, règles) + P3 (page) | À faire |
| A1-02 | En tant qu'administrateur, je veux créer, désactiver et modifier des comptes afin de gérer les accès | M | S1 | P1 | À faire |
| A1-03 | En tant qu'administrateur, je veux attribuer des rôles et des permissions afin de contrôler l'accès aux fonctionnalités | M | S1 | P1 | À faire |

Trois décisions de périmètre, prises dans le cadre de l'autonomie de P1 :

- **A1-03 n'ajoute pas de permissions au jeton.** « Attribuer des permissions » = attribuer les rôles
  dont la matrice fixe les permissions. Ajouter une permission au jeton casserait ADR-0003 et le
  contrat v1.
- **Aucun nouveau stockage.** Keycloak reste la source des comptes et des rôles ; pas de table P1 au
  Sprint 1 (voir risque 7 pour l'audit).
- **Pas de nouveau rôle ni de permission personnalisée.** Les quatre codes restent ceux du contrat ;
  en ajouter un est non cassant mais relève d'une annonce au Scrum of Scrums.

## 3. A1-01 — Se connecter avec son adresse `@estin.dz`

> **En tant qu'utilisateur, je veux me connecter avec mon email `@estin.dz` afin d'accéder à mon
> espace.**

### 3.1 Valeur et découpage

L'adresse ESTIN devient l'identifiant de connexion ; la personne n'a pas à connaître son
`person_id` (`etu-0083`). Le `person_id` reste la clé interne (contrat du jeton).

- **P1** : configuration du realm, règles de validation du domaine, messages, sessions, preuve.
- **P3** : page de connexion de la coque (design system) et flux PKCE ; P1 relit. L'interface est déjà
  demandée dans [interfaces.md](../../../docs/coordination/interfaces.md) (ligne « Connexion de la
  coque »).

### 3.2 Règles de gestion

1. Adresse acceptée : exactement une `@`, partie locale non vide, domaine égal à `estin.dz` **ou**
   sous-domaine de `estin.dz` (`etu.estin.dz`, `ens.estin.dz`…). Comparaison insensible à la casse,
   espaces de début et de fin ignorés, longueur totale ≤ 255.
2. Sont refusés : `karim.ouali`, `karim@`, `@estin.dz`, `a@@estin.dz`, `karim@estin.dz.evil`,
   `karim@estin.test` **en production**. Le message est en français et ne révèle pas si le compte
   existe.
3. En développement et en staging, la liste des domaines est configurable
   (`IDENTITY_ALLOWED_EMAIL_DOMAINS`) pour continuer d'accepter les adresses `.test` du référentiel
   P2 ([comptes-de-test.md](comptes-de-test.md)). En production, la valeur par défaut est `estin.dz`
   et ses sous-domaines. Aucun courriel n'est envoyé au Sprint 1 (SMTP désactivé).
4. Aucune auto-inscription : `registrationAllowed: false`. Keycloak ne sait pas restreindre un
   domaine nativement ; la règle est appliquée à la création du compte (A1-02), sur la page de
   connexion et par revue de configuration (point ouvert 1).
5. Erreurs de connexion : message **générique** pour identifiants faux (pas de distinction
   compte inconnu / mot de passe faux). Compte désactivé : message dédié, car Keycloak le renvoie de
   toute façon et la personne doit savoir qui contacter.
6. Protection contre la force brute : 5 échecs consécutifs → temporisation croissante, réinitialisée
   après succès (réglages Keycloak).
7. Sessions : jeton d'accès 15 min en développement, 5 min visées en staging ; renouvellement par
   jeton de rafraîchissement ; déconnexion = fin de session Keycloak (RP-initiated logout). Un jeton
   d'accès déjà émis reste valable jusqu'à son expiration (point ouvert 2).
8. Aucun mot de passe, jeton ou secret dans les journaux ; l'adresse est journalisée, jamais le mot
   de passe.

### 3.3 Critères d'acceptation

1. Avec un compte de démonstration `prenom.nom@etu.estin.dz` (créé en A1-02) et son mot de passe, la
   page de connexion mène à mon espace ; le jeton contient `person_id`, `roles` et `department_id`
   conformes à [format-jwt.md](format-jwt.md).
2. `karim.ouali@estin.test` en production (hors liste) est refusé **avant** l'appel à Keycloak, avec
   le message « Utilisez votre adresse ESTIN (@estin.dz) ». En développement, la même adresse d'un
   compte de test est acceptée.
3. `KARIM.OUALI@ETU.ESTIN.DZ` et ` karim.ouali@etu.estin.dz ` sont acceptés (casse et espaces).
   Les formes du point 2 des règles sont refusées sans redirection.
4. Un mot de passe faux affiche un message générique ; cinq échecs consécutifs déclenchent la
   temporisation ; le bon mot de passe fonctionne après le délai.
5. Un compte désactivé, avec le bon mot de passe, affiche « Votre compte est désactivé. Contactez
   l'administration. » et ne délivre aucun jeton.
6. La déconnexion invalide la session : le jeton de rafraîchissement ne permet plus d'obtenir de
   jeton, et l'utilisateur revient à l'écran de connexion.
7. Après une session expirée, la reconnexion ramène à la page demandée initialement, sans boucle.
8. `GET /api/v1/identity/me` avec le jeton renvoie les mêmes `personId`, `roles` et
   `departmentId` que le jeton.
9. La page de connexion et les messages sont en français ; le parcours est utilisable au clavier
   (champs étiquetés, erreur reliée au champ, focus visible).

### 3.4 Réalisation technique

- **Realm `estin`** (générateur `keycloak/generate-realm.mjs`, export régénéré) :
  - `loginWithEmailAllowed: true` et `duplicateEmailsAllowed: false` (déjà en place) ;
  - `registrationAllowed: false`, `resetPasswordAllowed: false` (réinitialisation par
    l'administration, A1-02), `verifyEmail: false` (pas de SMTP) ;
  - `bruteForceProtected: true` (5 échecs, temporisation croissante) ;
  - internationalisation activée, locale par défaut `fr` (page Keycloak de repli) ;
  - comptes créés avec `emailVerified: true` (l'administration fait foi jusqu'à l'arrivée du SMTP).
- **Client `estin-shell`** : PKCE S256 obligatoire, aucune clé de client. Redirections de
  développement `http://localhost:3000/*` (Next.js en direct) et `http://localhost:8000/*` (Caddy) ;
  URLs de staging fournies par P3.
- **Règles partagées** : P1 publie la règle de domaine et ses cas de test (vecteurs dans le contrat
  d'administration) ; P3 l'implémente dans la page. Pas de dépendance frontend à
  `@estin/identity-auth`.
- **Tests** : tests unitaires de la règle de domaine (vecteurs ci-dessus) ; test d'intégration du
  guard et de `/me` ; test E2E Playwright sur staging (connexion, mauvais mot de passe, compte
  désactivé, déconnexion) — écrit par P3, relu par P1.

### 3.5 Hors périmètre

Auto-inscription, mot de passe oublié par courriel, MFA, comptes externes (tuteurs d'entreprise),
fédération d'identité, thème graphique complet de Keycloak.

## 4. A1-02 — Créer, désactiver et modifier des comptes

> **En tant qu'administrateur, je veux créer, désactiver et modifier des comptes afin de gérer les
> accès.**

### 4.1 Modèle de compte

- Un compte = un `person_id` (identifiant de connexion, immuable) + une adresse `@estin.dz` + un état
  actif/inactif + zéro ou plusieurs rôles (A1-03).
- `person_id` est le `username` Keycloak ; l'identifiant interne Keycloak (`sub`) n'est jamais exposé.
- **Pas de suppression** : désactivation seulement (traçabilité, identifiants jamais réutilisés).
- Les comptes `etu-`/`ens-` correspondent à une fiche du référentiel P2 ; les comptes `adm-` n'ont
  pas de fiche (Sprint 0). L'existence et le rattachement sont vérifiés auprès de P2 (interface
  demandée).

### 4.2 Endpoints (contrat avant code)

Contrat à publier : `contracts/identity-admin.openapi.yaml`. Format des erreurs : `{ code, message,
detail }` de P3.

| Méthode | Chemin | Rôles | Rôle |
|---|---|---|---|
| `GET` | `/api/v1/identity/accounts` | `administration` | liste paginée (`query`, `status`, `role`, `departmentId`, `page`, `pageSize`) |
| `GET` | `/api/v1/identity/accounts/{personId}` | `administration` | détail d'un compte |
| `POST` | `/api/v1/identity/accounts` | `administration` | création |
| `PATCH` | `/api/v1/identity/accounts/{personId}` | `administration` | modification (nom, adresse, département) |
| `POST` | `/api/v1/identity/accounts/{personId}/deactivation` | `administration` | désactivation et révocation des sessions |
| `POST` | `/api/v1/identity/accounts/{personId}/reactivation` | `administration` | réactivation |
| `POST` | `/api/v1/identity/accounts/{personId}/password-reset` | `administration` | mot de passe temporaire et révocation des sessions |

Pas de verbe dans le chemin ; action métier = sous-ressource nominale
([routes-passerelle.md](routes-passerelle.md) §2).

Les écrans correspondants (liste, création, désactivation, rôles) relèvent de la coque (P3) et
consomment ce contrat ; P1 fournit les états, les messages et les exemples. Tant qu'ils ne sont pas
livrés, la démonstration se fait avec l'API documentée (`curl`), sans changer les critères
d'acceptation.

Création :

```json
{
  "personId": "etu-0107",
  "email": "amina.belkacem@etu.estin.dz",
  "firstName": "Amina",
  "lastName": "Belkacem",
  "departmentId": "dep-ia",
  "roles": ["student"]
}
```

Réponse `201` : représentation du compte, plus `initialPassword` **une seule fois** et
`mustChangePassword: true`. Si le mot de passe est perdu, l'administration le réinitialise.

### 4.3 Règles de gestion

1. Validation : `personId` au format du référentiel (`etu-`/`ens-`/`adm-` + 4 chiffres), existence de
   la fiche P2 pour `etu-`/`ens-`, adresse conforme à A1-01, adresse unique dans le realm (comptes
   désactivés compris), prénom/nom non vides (≤ 100 caractères), `departmentId` cohérent avec P2.
   Les rôles éventuellement fournis à la création suivent les règles de A1-03.
2. Seul le rôle `administration` est autorisé sur ces routes. Aucun autre rôle ne lit ni n'écrit un
   compte.
3. `PATCH` n'accepte que `email`, `firstName`, `lastName`, `departmentId`. Toute tentative de changer
   `personId` ou `roles` par ce chemin est refusée (`422`).
4. Création atomique : si la pose du mot de passe échoue après la création, le compte est supprimé
   (compensation) et l'API renvoie `503`. Aucun compte partiel ne reste.
5. Auto-protection : impossible de désactiver son propre compte ; impossible de désactiver le dernier
   compte `administration` actif. Le retrait du dernier rôle `administration` est traité en A1-03.
   Erreur `409`.
6. Chaque écriture est tracée : acteur (`person_id`), action, cible, horodatage, `X-Request-Id`. Le
   Keycloak Admin API voit le compte de service, pas l'administrateur : le journal applicatif est la
   source de l'acteur (voir risque 7). Aucun mot de passe ni jeton journalisé.
7. Pagination : `pageSize` par défaut 20, maximum 100 ; tri stable par `personId` ; réponse
   `{ items, page, pageSize, total }`.
8. Keycloak indisponible ou en délai dépassé : `503`, aucune écriture partielle ; les lectures seules
   sont réessayées (une fois).
9. Politique de mot de passe du realm : 12 caractères minimum, différent du `personId` et de
   l'adresse ; mot de passe temporaire généré (16 caractères), action `UPDATE_PASSWORD` exigée à la
   première connexion.

### 4.4 Codes d'erreur

Codes propres à P1, préfixés par le module, aux statuts du catalogue P3.

| HTTP | Code | Cas |
|---|---|---|
| 404 | `IDENTITY_ACCOUNT_NOT_FOUND` | `personId` inconnu |
| 409 | `IDENTITY_ACCOUNT_EXISTS` | compte déjà existant |
| 409 | `IDENTITY_EMAIL_TAKEN` | adresse déjà utilisée |
| 409 | `IDENTITY_ACCOUNT_PROTECTED` | désactivation de soi-même ou du dernier administrateur |
| 422 | `VALIDATION_FAILED` | format d'adresse, `personId`, champs ; `detail.fields` |
| 422 | `IDENTITY_PERSON_UNKNOWN` | aucune fiche P2 pour ce `person_id` |
| 422 | `IDENTITY_DEPARTMENT_MISMATCH` | département absent ou différent de P2 |
| 503 | `IDENTITY_PROVIDER_UNAVAILABLE` | Keycloak Admin API indisponible |
| 401/403 | `AUTH_*` | jeton absent/invalide ou rôle insuffisant |

### 4.5 Critères d'acceptation

1. L'administration crée un compte avec un `personId` de fiche P2, une adresse `@estin.dz` et le rôle
   `student` : `201`, le compte apparaît dans la liste, `initialPassword` est renvoyé une seule fois.
2. La personne créée se connecte avec son adresse (A1-01) et doit changer son mot de passe à la
   première connexion.
3. Créer deux fois le même `personId` renvoie `409` et ne crée pas de second utilisateur Keycloak.
4. Une adresse hors domaine, mal formée ou déjà utilisée est refusée (`422`/`409`) ; aucun compte
   n'est créé et `detail.fields` désigne le champ fautif.
5. Un `personId` `etu-`/`ens-` absent du référentiel P2 est refusé (`422`).
6. Un utilisateur `teacher` ou `department-head` qui appelle ces routes reçoit `403` ; aucune donnée
   de compte n'est divulguée.
7. Modifier le nom et l'adresse met à jour le compte ; la nouvelle adresse permet de se connecter,
   l'ancienne plus ; le jeton suivant porte le nouveau nom.
8. La désactivation révoque les sessions : la connexion est refusée, le rafraîchissement échoue. Un
   jeton d'accès déjà émis reste accepté jusqu'à son expiration (≤ 5 min en staging) : limite assumée
   et documentée (risque 2).
9. La réactivation rétablit la connexion avec le même `personId` et les mêmes rôles.
10. La réinitialisation renvoie un nouveau mot de passe temporaire, révoque les sessions et exige son
    changement à la connexion suivante.
11. Ni l'auto-désactivation ni la désactivation du dernier administrateur actif ne sont possibles
    (`409`) ; le message indique quoi faire.
12. Chaque écriture produit une entrée de journal avec l'acteur, la cible et le `X-Request-Id`.
13. Keycloak arrêté : les écritures renvoient `503` au format commun ; aucun compte partiel.

### 4.6 Réalisation technique

- **Paquet** : `platform/identity/admin/`, paquet `@estin/identity-admin` (NestJS 12, ESM,
  `scope:platform`, `scope:identity`, `type:backend`), qui dépend de `@estin/identity-auth` pour les
  décorateurs et `AuthenticatedUser`. Le guard global reste enregistré une seule fois par
  l'application hôte ; le paquet d'administration ne l'enregistre pas. P3 monte
  `IdentityAdminModule` (interface demandée).
- **Keycloak Admin REST** (26.x) par un client de service `estin-identity-admin` (confidentiel,
  service accounts uniquement, rôles `manage-users`, `view-users`, `query-users`, `view-realm`) ;
  moindre privilège, pas d'accès à la configuration du realm. Secret en variable d'environnement ;
  en développement, valeur publique documentée comme `estin-dev` (jamais en production).
- **Configuration** : `IDENTITY_KEYCLOAK_ADMIN_URL` (défaut `http://localhost:8080`),
  `IDENTITY_KEYCLOAK_REALM` (`estin`), `IDENTITY_KEYCLOAK_ADMIN_CLIENT_ID`,
  `IDENTITY_KEYCLOAK_ADMIN_CLIENT_SECRET`, `IDENTITY_ALLOWED_EMAIL_DOMAINS`,
  `IDENTITY_KEYCLOAK_TIMEOUT_MS` (défaut 3000). Démarrage refusé si une valeur de production manque.
- **Abstraction testable** : interface `IdentityProvider` (`createAccount`, `updateAccount`,
  `setEnabled`, `resetPassword`, `listAccounts`, `getAccount`, `getRoles`, `setRoles`) avec
  implémentation Keycloak et `FakeIdentityProvider` en mémoire pour les tests. Aucun test unitaire
  n'appelle Keycloak.
- **Rôles** : les rôles sont des rôles client de `estin-api` ; l'adaptateur utilise les
  `role-mappings` de ce client, pas les rôles de realm.
- **Mots de passe** : générés côté serveur (`crypto.randomBytes`), jamais journalisés, renvoyés une
  seule fois ; `temporary: true` + `UPDATE_PASSWORD`.
- **Audit** : journal structuré JSON (`actorPersonId`, `action`, `targetPersonId`, `requestId`,
  `outcome`) émis par l'API ; événements d'administration Keycloak activés en complément.
- **Tests** : un test d'intégration par endpoint avec `FakeIdentityProvider` (succès, 403, 404, 409,
  422, 503) ; un test de fumée sur staging avec le vrai Keycloak ; tests de la génération et de la
  non-journalisation des mots de passe.

### 4.7 Hors périmètre

Suppression définitive, import en masse, création en libre-service, envoi d'invitation par courriel,
gestion des attributs P2 (nom, département) — P2 en reste la source de vérité —, administration
déléguée par département.

## 5. A1-03 — Attribuer des rôles et des permissions

> **En tant qu'administrateur, je veux attribuer des rôles et des permissions afin de contrôler
> l'accès aux fonctionnalités.**

### 5.1 Principe

Les permissions ne sont **pas** des objets stockés ni des claims : elles découlent du rôle, selon la
matrice publiée dans [roles-et-permissions.md](roles-et-permissions.md). « Attribuer des
permissions » = attribuer ou retirer un rôle. Le catalogue des rôles et permissions est exposé en
lecture pour l'interface d'administration, jamais modifiable par l'API.

### 5.2 Endpoints

| Méthode | Chemin | Rôles | Rôle |
|---|---|---|---|
| `GET` | `/api/v1/identity/roles` | `administration` | catalogue des rôles et permissions (lecture) |
| `GET` | `/api/v1/identity/accounts/{personId}/roles` | `administration` ; `department-head` pour son département | rôles effectifs |
| `PUT` | `/api/v1/identity/accounts/{personId}/roles` | `administration` | remplacement complet de la liste des rôles |

`PUT` est idempotent : renvoyer la même liste ne change rien. Corps : `{ "roles": ["teacher",
"department-head"] }` ; liste vide acceptée (compte sans rôle, accès fermé partout sauf `/me`).

### 5.3 Règles de gestion

1. Seuls les quatre codes du contrat sont acceptés : `student`, `teacher`, `administration`,
   `department-head`. Tout autre code est refusé (`422`), sans mise à jour partielle.
2. `department-head` exige `teacher` dans la même requête : un chef est toujours enseignant. La
   combinaison incomplète est refusée avec un message explicite (pas d'ajout implicite).
3. `department-head` n'est attribuable qu'à la personne que P2 désigne comme chef du département
   (`headTeacherId`) : sinon `422`. Un seul chef par département.
4. Retrait du rôle `administration` : interdit sur soi-même (auto-verrouillage) et interdit sur le
   dernier administrateur actif (`409`).
5. Un changement de rôle révoque les sessions du compte : le jeton suivant porte les nouveaux
   rôles ; un jeton déjà émis reste valable jusqu'à son expiration (point ouvert 2). En staging, la
   durée de vie de 5 min borne la fenêtre.
6. Lecture par un `department-head` : uniquement les comptes de **son** département (comparaison avec
   `department_id` de son jeton et le département P2 du compte) ; sinon `403`.
7. Les rôles restent triés dans un ordre stable dans les réponses ; les doublons sont ignorés.
8. Le catalogue est publié dans `contracts/roles.json`, généré depuis la source de vérité du code,
   avec un test qui échoue si le contrat publié et le code divergent. La matrice `.md` reste la
   référence de revue.
9. Toute modification est auditée comme en A1-02 (acteur, avant/après, `X-Request-Id`).

### 5.4 Codes d'erreur

| HTTP | Code | Cas |
|---|---|---|
| 404 | `IDENTITY_ACCOUNT_NOT_FOUND` | `personId` inconnu |
| 422 | `IDENTITY_ROLE_UNKNOWN` | code de rôle hors contrat |
| 422 | `IDENTITY_ROLE_COMBINATION_INVALID` | `department-head` sans `teacher`, doublon incohérent |
| 422 | `IDENTITY_HEAD_MISMATCH` | personne qui n'est pas le chef désigné par P2 |
| 409 | `IDENTITY_SELF_DEMOTION` | retrait de son propre rôle `administration` |
| 409 | `IDENTITY_LAST_ADMIN` | retrait du dernier administrateur actif |
| 403 | `AUTH_FORBIDDEN` | rôle insuffisant ou hors département |

### 5.5 Critères d'acceptation

1. `GET /roles` renvoie les quatre rôles avec leurs permissions, conformes à la matrice ; aucune
   route d'écriture du catalogue n'existe.
2. L'administration ajoute `teacher` à un compte `ens-` : `200` ; le jeton suivant contient
   `teacher` et une route `@Roles('teacher')` répond `200`.
3. `["department-head"]` seul est refusé (`422`) ; `["teacher", "department-head"]` est accepté.
4. Attribuer `department-head` à une personne qui n'est pas le chef P2 du département est refusé
   (`422`).
5. Le retrait d'un rôle prend effet : après reconnexion, la route correspondante répond `403`.
6. Un `student` qui appelle `PUT` reçoit `403` ; un `department-head` peut lire les rôles de son
   département mais pas ceux d'un autre (`403`).
7. L'administration ne peut pas retirer son propre rôle `administration` (`409`) ni celui du dernier
   administrateur actif (`409`).
8. Un code inconnu renvoie `422` et laisse les rôles inchangés.
9. `PUT` avec la même liste renvoie `200` sans nouvelle entrée d'audit.
10. Chaque changement produit une entrée d'audit avec l'acteur, la liste avant et après.

### 5.6 Réalisation technique

- Même paquet `@estin/identity-admin` ; catalogue `ROLE_CATALOG` en TypeScript (libellés français,
  description, permissions) et génération de `contracts/roles.json`.
- L'adaptateur `setRoles` remplace les `role-mappings` du client `estin-api` ; après écriture,
  `logout` des sessions du compte (Admin API).
- La cohérence `department-head` s'appuie sur P2 (interface demandée) ; tant qu'elle n'est pas
  disponible, l'attribution est bloquée en production et autorisée en développement avec un
  avertissement journalisé — jamais de contournement silencieux.
- Tests : table de décision des combinaisons, escalade de privilèges (auto-attribution, dernier
  admin), portée département, idempotence, cohérence du contrat `roles.json`.

### 5.7 Hors périmètre

Rôles personnalisés, permissions fines par endpoint dans le jeton, délégation d'administration,
écran d'audit, attribution en masse.

## 6. Plan de travail

Le contrat passe avant le code (principe 1 du cadre de travail).

| Ordre | Tâche | Propriétaire | Dépend de | Preuve attendue |
|---|---|---|---|---|
| 1 | Contrat `identity-admin.openapi.yaml`, `roles.json`, codes `IDENTITY_*` | P1 | Matrice validée | Contrat relu par P3, exemples valides |
| 2 | Realm 0.3 : connexion par e-mail, anti-force brute, client admin, locales | P1 | — | Export régénéré, tests du générateur |
| 3 | Paquet `@estin/identity-admin` + adaptateur Keycloak + faux fournisseur | P1 | 1, 2 | Tests unitaires, démarrage à blanc |
| 4 | A1-02 : comptes, désactivation, réinitialisation, audit | P1 | 3 | Un test d'intégration par endpoint |
| 5 | A1-03 : catalogue, attribution, garde-fous | P1 | 3, 4 | Tests des combinaisons et de l'escalade |
| 6 | A1-01 : page de connexion et parcours PKCE ; écrans d'administration si P3 les engage | P3 | 2, 1 | E2E Playwright sur staging |
| 7 | Branchement dans l'application hôte, secrets et déploiement staging | P3 | 3 | Démo de bout en bout |
| 8 | Notes de version 0.3.0, exemples d'utilisation, mise à jour des docs | P1 | 4, 5 | Note + exemples `curl` |

## 7. Dépendances et interfaces

- **P2** : vérification d'existence et de rattachement d'une personne (création de compte,
  cohérence `department-head`). Ligne `Demandé` ajoutée dans
  [interfaces.md](../../../docs/coordination/interfaces.md). Contournement si P2 est en retard : la
  démonstration utilise des personnes fictives locales, jamais de compte de production inventé.
- **P3** : page de connexion et flux PKCE ; montage de `IdentityAdminModule` ; écrans d'administration
  s'ils sont engagés ; configuration des secrets ; journal centralisé ; Playwright. Ligne `Demandé`
  ajoutée.
- **Keycloak** : version 26.x fixée par P3 ; l'API Admin REST utilisée est stable dans cette version.
- Aucune brique hors stack : pas d'ADR de stack. Un ADR sera proposé **si** le comité exige une
  révocation immédiate des jetons (point ouvert 2).

## 8. Definition of Done

Celle du [cadre de travail](../../../docs/cadre-de-travail.md) § Definition of Done, plus pour P1 :

- contrat OpenAPI à jour et conforme au code, publié avant l'implémentation ;
- au moins un test d'intégration par endpoint, et un test de fumée sur staging avec le vrai Keycloak ;
- erreurs au format commun, messages en français, aucun secret ni mot de passe dans les journaux ;
- note de version 0.3.0 et exemple d'utilisation `curl` pour les équipes métier ;
- documentation mise à jour : README P1, roles-et-permissions, comptes-de-test, routes-passerelle ;
- démonstration sur staging acceptée par le PO ;
- aucun changement cassant du contrat du jeton ni de la matrice des rôles.

## 9. Risques et points ouverts

| # | Risque / question | Impact | Mitigation ou proposition | À trancher par |
|---|---|---|---|---|
| 1 | Domaine `@estin.dz` réel alors que les données de test utilisent `.test` | Envoi de courriel à de vraies adresses, confusion staging/production | SMTP désactivé, liste de domaines par environnement, données fictives ; aucun courriel au Sprint 1 | PO P1 + comité |
| 2 | Révocation immédiate impossible avec un JWT stateless | Un rôle retiré reste effectif jusqu'à l'expiration du jeton (≤ 15 min en dev, ≤ 5 min en staging) | Durée de vie courte en staging, révocation des sessions ; ADR si le comité exige zéro fenêtre | Comité |
| 3 | Dépendance P2 non livrée à temps | Impossible de valider une personne ou un chef | Démonstration sur données fictives locales, attribution `department-head` bloquée en production | P1 + P2 |
| 4 | Secret du client d'administration compromis | Prise de contrôle de tous les comptes | Moindre privilège, secret hors dépôt, rotation, staging uniquement | P1 + P3 |
| 5 | Verrouillage : plus aucun administrateur actif | Plateforme inadministrable | Garde-fous A1-02/A1-03 + procédure de secours par la console (documentée, hors API) | P1 |
| 6 | Keycloak Admin API lente ou indisponible | Erreurs 503, opérations perdues | Délai 3 s, un réessai sur les lectures seules, messages clairs | P1 |
| 7 | Audit incomplet : le compte de service masque l'administrateur réel | Traçabilité insuffisante en cas d'incident | Journal applicatif structuré avec acteur et `X-Request-Id` ; table d'audit dédiée au Sprint 2 | P1 + comité |
| 8 | Glissement vers des permissions dans le jeton | Rupture ADR-0003 et du contrat v1 | Périmètre explicite (5.1), revue de contrat | PO P1 |
| 9 | Comptes de test `.test` refusés en staging | Démonstrations cassées | Configuration `IDENTITY_ALLOWED_EMAIL_DOMAINS`, compte de démo `@estin.dz` créé par A1-02 | P1 |

Points ouverts à trancher avant le Sprint Planning :

1. Faut-il accepter les sous-domaines `etu.`/`ens.` ou seulement `estin.dz` ? Proposition : accepter
   tous les sous-domaines, refuser tout autre domaine.
2. La fenêtre de 5 minutes sans révocation immédiate est-elle acceptable pour l'administration ?
3. `department-head` sans `teacher` : refus explicite (proposition) ou ajout automatique ?
4. Cohérence entre le préfixe de `person_id` et le rôle : un `etu-` ne peut-il porter que `student` ?
   Proposition : oui en production, contrôle d'avertissement en développement.
5. Réinitialisation de mot de passe sans SMTP : remise en main propre par l'administration
   (proposition) jusqu'à l'arrivée du courriel.
6. Audit : conserver le journal applicatif seul au Sprint 1, table dédiée au Sprint 2 ?
7. Les écrans d'administration (hors page de connexion) sont-ils engagés par P3 au Sprint 1, ou la
   démonstration se fait-elle par l'API documentée ?

## 10. Hors périmètre du Sprint 1

- Inscription libre, mot de passe oublié en libre-service, MFA, fédération d'identité.
- Comptes externes (tuteurs d'entreprise, intervenants) et rôles supplémentaires.
- Permissions fines stockées ou portées par le jeton.
- Suppression définitive de compte, import en masse, écran d'audit.
- Administration déléguée par département au-delà de la lecture prévue par la matrice.
