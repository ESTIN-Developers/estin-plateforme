# ADR-0007 — Double authentification : TOTP natif Keycloak obligatoire pour les rôles sensibles

- **Statut** : Proposé
- **Date** : 2026-12-22
- **Proposé par** : P1 — Identité et accès (issue #9, A1-08)
- **Équipes impactées** : P3 (réimport du realm sur staging), toutes (connexion des comptes sensibles)

## Contexte

Les rôles `administration` et `department-head` donnent accès à la gestion des comptes, aux rôles
et aux décisions de département. Aujourd'hui, ils se connectent avec un mot de passe seul, alors
que l'authentification de la plateforme est centralisée dans le realm Keycloak `estin` (ADR-0002,
ADR-0005). L'issue #9 demande une authentification à deux facteurs pour les rôles sensibles, sans
réécrire le flux d'authentification. Les équipes métier sont déjà connectées via `estin-shell` ;
toute contrainte doit rester dans Keycloak et être visible en français.

## Options envisagées

1. **TOTP natif Keycloak (application d'authentification)** — flux natif, aucune dépendance SMTP
   ni extension, pages et thème déjà en place, testable hors ligne ; demande à l'utilisateur
   d'installer une application et de gérer la perte de son appareil.
2. **Code par courriel** — plus accessible ; mais exige un SMTP fiable (A1-04), un authentificateur
   personnalisé hors de la stack actuelle et une dépendance à la messagerie pour se connecter.
3. **WebAuthn / clés d'accès** — sécurité forte et sans code ; mais parcours et matériel moins
   prévisibles pour les comptes de test et les postes de l'ESTIN, hors demande de l'issue.

Pour l'application :
a. **Obligatoire au prochain login pour les rôles sensibles** — l'utilisateur enrôle son facteur
   avant d'entrer ; pas de période de grâce à suivre.
b. **Optionnelle pour tous** — aucun impact utilisateur ; ne protège que les volontaires.
c. **Obligatoire avec délai de grâce** — plus souple ; demanderait un état et une logique hors
   du realm.

Pour la récupération :
i. **Réinitialisation par un administrateur** — suppression du credential OTP dans la console
   Keycloak ; l'utilisateur ré-enrôle à la connexion suivante.
ii. **Codes de secours** — autonome ; ajoute une page et des messages à tester.
iii. **Courriel libre-service** — hors périmètre (SMTP, A1-04).

## Décision

Option 1, option a et option i : la double authentification est **TOTP natif Keycloak**, obligatoire
au prochain login pour `administration` et `department-head`, portée par un flux d'authentification
`browser` du realm qui conditionne l'étape OTP sur les rôles (client `estin-api`), sans action
requise stockée par utilisateur. Le client de développement `estin-dev-cli` reste hors 2FA
(flux direct, développement et staging uniquement). En cas de perte d'appareil, un administrateur
supprime le credential OTP dans la console ; le flux réimpose l'enrôlement.

## Conséquences

- Aucun changement de code côté équipes métier : les pages OTP natives de Keycloak (thème `estin`,
  en français) s'intercalent dans le parcours `estin-shell`.
- Tout compte portant `administration` ou `department-head` — existant ou créé/promu plus tard
  via l'API des comptes ou des rôles — est contraint automatiquement au prochain login navigateur.
- Les sessions SSO déjà ouvertes restent valides jusqu'à leur fin (1 h d'inactivité, 10 h au
  maximum) ; en développement, le realm est réimporté à chaque démarrage.
- P3 doit réimporter le realm sur staging pour appliquer le flux ; le thème `estin` est déjà
  demandé par P1.
- La réinitialisation de mot de passe (A1-04), aujourd'hui désactivée (`resetPasswordAllowed: false`),
  devra n'offrir aucun contournement de la 2FA pour les rôles sensibles lorsqu'elle sera activée.
- Le courriel de secours, les codes de secours et WebAuthn restent hors périmètre ; un facteur
  supplémentaire fera l'objet d'un nouvel ADR s'il est retenu.
