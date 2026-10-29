# ADR-0003 — Claims du jeton d'accès : identifiant métier, rôles à plat, pas de permissions

- **Statut** : Proposé
- **Date** : 2026-10-29
- **Proposé par** : P1 — Identité et accès
- **Équipes impactées** : toutes (P2 et P3 en premier)

## Contexte

Toutes les équipes vont lire l'utilisateur courant dans le jeton émis par Keycloak (ADR-0002).
Le format doit être figé au Sprint 0 : le changer ensuite est cassant pour une vingtaine d'équipes.
Trois questions : quel identifiant de personne, où mettre les rôles, faut-il y mettre les permissions.

Par défaut, Keycloak met les rôles dans `realm_access.roles` (mélangés avec `offline_access`,
`uma_authorization`, `default-roles-…`) et dans `resource_access.<client>.roles`, et identifie
l'utilisateur par `sub`, un UUID interne qui change si le realm est recréé.

## Options envisagées

1. **Format Keycloak par défaut** (`sub` + `realm_access.roles`) — rien à configurer ; mais rôles
   techniques parasites, structure propre à Keycloak dans le code de chaque module, et `sub`
   instable entre environnements (impossible d'aligner les données de test avec P2).
2. **Claims dédiés à plat** : `person_id` (identifiant métier partagé avec P2), `roles` (tableau
   contenant uniquement les rôles applicatifs, portés par le client `estin-api`), `department_id` —
   quelques mappers à configurer ; format indépendant de Keycloak et stable.
3. **Option 2 + permissions fines dans le jeton** (`permissions: ["core-data:students:read", …]`) —
   contrôle très précis, mais jeton volumineux, permissions figées jusqu'à expiration, et toute
   nouvelle permission d'un module oblige à modifier Keycloak.

## Décision

Option 2. Le jeton porte `person_id`, `roles` (à plat, codes `student`, `teacher`,
`administration`, `department-head`), `department_id` et les claims d'affichage standard.
Les permissions ne sont pas dans le jeton : chaque module les déduit des rôles (`@Roles`) et
vérifie la portée (« soi », « son département ») avec `person_id` et `department_id`.
`sub` est déclaré opaque et ne doit pas être stocké.

## Conséquences

- Les modules stockent `person_id` (ex. `etu-0083`), identique à l'identifiant du référentiel P2 :
  pas de table de correspondance, jeux de données de test alignés par construction.
- Les identifiants sont ceux du référentiel de P2 (`etu-0083`, `ens-0009`, `dep-ia` ; voir ADR-0004) ;
  P1 n'ajoute que le préfixe `tst-` pour ses comptes techniques sans fiche.
- Le code des modules ne dépend pas de la structure Keycloak ; changer de fournisseur ne toucherait
  que la bibliothèque `@estin/identity-auth`.
- Ajouter un rôle reste un ajout non cassant ; le renommer est cassant.
- Les rôles d'un utilisateur ne changent dans ses jetons qu'au renouvellement (15 min max en dev).
- Contrat détaillé : `platform/identity/docs/format-jwt.md` et `platform/identity/contracts/jwt-claims.schema.json`.
