# ADR-0006 — Gestion des comptes : Keycloak seule source, API P1 par compte de service

- **Statut** : Proposé
- **Date** : 2026-11-29
- **Proposé par** : P1 — Identité et accès (story A1-02)
- **Équipes impactées** : P3 (branchement de l'API et des pages, secret du compte de service), toutes (lecture)

## Contexte

Un administrateur doit créer, modifier, désactiver et réactiver des comptes. Le cadre impose une
seule source de vérité : aucun autre module ne stocke de mot de passe ni ne gère d'utilisateurs.
Il faut aussi : une façon de choisir son mot de passe, couper les sessions d'un compte désactivé,
empêcher un administrateur de se bloquer lui-même, et journaliser chaque action (qui, quoi, quand).
Le journal d'audit complet (A1-06) et la matrice des rôles (A1-03) viendront plus tard.

## Options envisagées

1. **Table des comptes dans PostgreSQL (schéma `identity`) synchronisée avec Keycloak** — requêtes
   riches ; mais deux sources de vérité à garder cohérentes.
2. **Keycloak seul, piloté par l'API d'administration de Keycloak via un compte de service P1** —
   une seule source ; l'API `/api/v1/identity/accounts` (contrat stable, format d'erreur commun)
   masque Keycloak ; recherche limitée à ce que propose Keycloak (nom, prénom, adresse).
3. **Console d'administration de Keycloak donnée aux administrateurs** — rien à développer ; mais
   en anglais, hors de la coque, sans règles métier (domaine, auto-désactivation) ni journal à nous.

Pour le mot de passe initial :

a. **Mot de passe provisoire** affiché une fois à l'administrateur, changement imposé à la première
   connexion (action Keycloak `UPDATE_PASSWORD`) — aucun serveur de courriel nécessaire.
b. **Lien « choisir mon mot de passe » par courriel** — meilleure expérience ; mais exige un SMTP et
   recoupe la réinitialisation par courriel (A1-04).

## Décision

Option 2 et option a.

- Client confidentiel `estin-identity-admin` à compte de service, droits minimaux
  (`view-users`, `query-users`, `manage-users` du realm `estin`) ; secret dans
  `IDENTITY_ADMIN_CLIENT_SECRET`, jamais dans le dépôt.
- Accès réservé à `ACCOUNT_MANAGER_ROLES` = `administration` (liste provisoire, une constante à
  changer quand A1-03 créera un rôle d'administration dédié).
- Pas de suppression : désactivation (`enabled: false`) + fermeture des sessions Keycloak ; le jeton
  d'accès déjà émis expire en 5 min au plus (ADR-0005).
- Un administrateur ne peut ni se désactiver ni se retirer le rôle d'administration.
- Journal : une ligne JSON par action (auteur, compte, champs avant/après, date, `X-Request-Id`)
  derrière l'interface `AccountAuditSink`, remplaçable par une table d'audit (A1-06).

## Conséquences

- Aucune table « utilisateurs » dans la plateforme ; les modules continuent de ne connaître que
  `person_id` (jeton) et le référentiel de P2.
- P3 doit fournir `IDENTITY_ADMIN_CLIENT_SECRET` (généré par Keycloak, copié depuis la console) à l'API
  hôte, et brancher `IdentityAccountsModule` et les pages `/administration/comptes`.
- La recherche porte sur nom, prénom et adresse (capacités de Keycloak) ; un filtre par rôle ou par
  département demandera un autre mécanisme (A1-03).
- A1-04 pourra ajouter le lien par courriel sans changer l'API (nouvelle action Keycloak).
