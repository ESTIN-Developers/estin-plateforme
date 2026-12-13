# ADR-0005 — Connexion à la plateforme : OIDC côté serveur de la coque, comptes @estin.dz

- **Statut** : Proposé
- **Date** : 2026-11-29
- **Proposé par** : P1 — Identité et accès (story A1-01)
- **Équipes impactées** : P3 (coque Next.js), P2 (adresses des comptes de test), toutes (jeton)

## Contexte

ADR-0002 a retenu Keycloak comme fournisseur d'identité ; il reste à décider **comment la coque
connecte l'utilisateur** et quelles adresses sont acceptées. Exigences de la story A1-01 :
connexion avec une adresse `@estin.dz` (refus côté serveur des autres domaines, message clair),
message générique en cas d'erreur d'identifiants, message explicite pour un compte désactivé,
protection contre la force brute, déconnexion qui invalide la session, jeton standard vérifiable
par tous les modules. Contraintes : ne pas écrire nous-mêmes le hachage des mots de passe, les
sessions SSO ni la signature des jetons ; rester dans la stack (pas de Java) ; permettre plus tard
la réinitialisation par courriel (A1-04), le SSO entre modules (A1-07) et la double authentification
(A1-08) sans réécriture.

## Options envisagées

1. **Mot de passe saisi dans la coque, envoyé à Keycloak (« password grant »)** — contrôle total
   des messages ; mais flux déprécié par OAuth 2.1, la coque voit les mots de passe, et la double
   authentification (A1-08) ou le SSO (A1-07) imposeraient de tout refaire.
2. **Client public dans le navigateur (PKCE, jetons en mémoire JavaScript)** — standard, simple ;
   mais les jetons sont lisibles par tout script de la page (XSS) et les pages rendues par le
   serveur Next.js ne connaissent pas l'utilisateur.
3. **Code d'autorisation + PKCE exécuté par le serveur Next.js (« backend for frontend »)** —
   la saisie du mot de passe a lieu chez Keycloak (thème ESTIN) ; les jetons restent sur le
   serveur, dans un cookie `HttpOnly` chiffré ; les composants serveur connaissent l'utilisateur.
   Plus de code côté coque (fourni par P1 dans `@estin/identity-web`).
4. **Option 3 + authentificateur Keycloak sur mesure (Java) pour refuser le domaine dans Keycloak** —
   contrôle le plus strict ; mais introduit Java et une construction d'extension hors de la stack.

## Décision

Option 3, avec `openid-client` (bibliothèque certifiée OpenID) et `jose` (chiffrement des cookies).

- **Domaine** : seules les adresses `@estin.dz` sont acceptées, vérifiées à trois niveaux :
  (a) formulaire de la coque, contrôle **serveur** avant toute redirection vers Keycloak ;
  (b) profil utilisateur du realm : aucune autre adresse ne peut être enregistrée sur un compte ;
  (c) contrôle de l'adresse du jeton au retour de Keycloak (défense en profondeur).
- **Keycloak** garde mots de passe, sessions, signature des jetons, blocage après 5 échecs
  (1 min doublée jusqu'à 15 min, jamais définitif) et refus des comptes désactivés.
  Thème `estin` : messages en français, message générique pour identifiants invalides.
- **Jeton d'accès** : 5 min (au lieu de 15) ; renouvelé par le serveur de la coque. Un compte
  désactivé perd l'accès en 5 min au plus.
- **Déconnexion** : `POST` uniquement ; révocation du jeton de rafraîchissement, effacement du
  cookie, fin de la session Keycloak (`end_session_endpoint`).
- **Comptes de test** : adresse de connexion `<person_id>@estin.dz` (ex. `etu-0083@estin.dz`),
  jamais un « prenom.nom@estin.dz » inventé qui pourrait appartenir à une vraie personne (loi 18-07).

## Conséquences

- Le contrat du jeton (ADR-0003) ne change pas, sauf la valeur du claim `email`, désormais toujours
  `@estin.dz` (ajout non cassant : l'adresse n'est qu'affichée).
- P3 branche `@estin/identity-web` dans la coque : trois routes, le proxy Next.js, la page
  `/espace`, la variable `IDENTITY_SESSION_SECRET` ; et monte le thème `keycloak/themes/` dans le
  conteneur Keycloak (demandes dans `docs/coordination/interfaces.md`).
- L'adresse de connexion d'un compte de test diffère de l'adresse institutionnelle du référentiel
  de P2 (`@estin.test`) : P2 reste la source de vérité des personnes ; P1 l'est des comptes.
- Limite connue : sur la page de Keycloak, l'identifiant interne (`etu-0083`) reste accepté à la
  place de l'adresse. Le fermer exige l'option 4 ; à rediscuter si le comité le juge nécessaire.
- A1-04 (courriel), A1-07 (SSO), A1-08 (2FA) se configurent dans Keycloak sans toucher à la coque.
