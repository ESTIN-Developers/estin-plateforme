# Realm Keycloak de développement (`estin`)

« Faux serveur » d'authentification du Sprint 0. **Développement et staging uniquement.**

| Fichier | Rôle |
|---|---|
| [`import/realm-estin-dev.json`](import/realm-estin-dev.json) | Export importable du realm — **généré, ne pas éditer à la main** |
| [`comptes-de-test.json`](comptes-de-test.json) | Source des comptes de test |
| [`generate-realm.mjs`](generate-realm.mjs) | Génère l'export (Node.js, sans dépendance) |
| [`themes/estin/`](themes/estin/login/) | Thème de connexion (messages en français) |

Cible : Keycloak 26.x (version exacte fixée par P3 dans le Docker Compose ; flux MFA vérifié
sur 26.8.1).

## Double authentification (A1-08)

Les rôles sensibles `administration` et `department-head` (rôles client `estin-api`) doivent
utiliser une application d'authentification (TOTP) à chaque connexion navigateur, au prochain
login sans période de grâce ([ADR-0010](../../../docs/adr/0010-double-authentification.md),
Proposé). Le détail du parcours et la vérification manuelle sont dans
[docs/A1-auth.md §10](../docs/A1-auth.md#10-double-authentification-totp-a1-08).

- **Flux navigateur** : `browser-estin-mfa` est lié au realm (`browserFlow`). Après
  `Username Password Form`, il garde la 2FA par défaut pour les comptes déjà enrôlés puis ajoute
  deux sous-flux conditionnels par rôle (`Condition - user role` sur
  `estin-api.administration` et `estin-api.department-head`), avec `Condition - sub-flow executed`
  (`not-executed`) pour ne pas demander deux fois l'OTP. `OTP Form` en `REQUIRED` déclenche
  l'enrôlement `CONFIGURE_TOTP` si le compte n'a pas de facteur.
- **Aucune action requise par utilisateur** : l'obligation dépend du rôle ; un compte créé ou
  promu plus tard est soumis automatiquement au prochain login.
- **Politique OTP** : TOTP, 6 chiffres, SHA-1 (`HmacSHA1`), période 30 s, fenêtre 1, code non
  réutilisable (`otpPolicyCodeReusable: false`).
- **Développement** : le client `estin-dev-cli` utilise le flux `estin-dev-cli-direct-grant`
  (mot de passe seul, sans OTP) via `authenticationFlowBindingOverrides.direct_grant` ; le flux
  `direct grant` du realm reste intact. `estin-dev-cli` est réservé au développement et au
  staging (jamais en production).
- **Récupération** : dans la console Keycloak (`admin`/`admin` en local), supprimer le credential
  OTP du compte (Users → compte → Credentials → OTP → Delete) ; le login navigateur suivant
  réimpose l'enrôlement.
- **Thème** : les écrans OTP natifs (`login-otp.ftl`, `login-config-totp.ftl`) sont traduits
  dans [`themes/estin/login/messages/messages_fr.properties`](themes/estin/login/messages/messages_fr.properties).
- Un realm déjà importé (staging) ne prend pas ces changements sans réimport ; en local, le
  conteneur réimporte le realm à chaque démarrage.

## Contenu

- Rôles applicatifs : rôles du client `estin-api` (`student`, `teacher`, `administration`,
  `department-head`), copiés dans le claim `roles` à plat.
- Profil utilisateur déclaratif avec les attributs `person_id` et `department_id` (modifiables par
  un administrateur seulement), copiés dans les claims du même nom.
- Clients :
  - `estin-api` : audience des jetons, porte les rôles, ne délivre pas de jeton ;
  - `estin-shell` : client public de la coque, code d'autorisation + PKCE (S256), redirections
    `http://localhost:3000/*` et `http://localhost/*` ;
  - `estin-dev-cli` : client public à mot de passe direct, pour `curl` et les tests automatisés.
- 12 comptes de test (dont un désactivé), mot de passe `estin-dev` : voir [docs/comptes-de-test.md](../docs/comptes-de-test.md).
- Double authentification TOTP (A1-08) : flux navigateur `browser-estin-mfa` (obligatoire pour
  `administration` et `department-head`) et flux `estin-dev-cli-direct-grant` sans OTP pour le
  client de développement — détail dans « Double authentification (A1-08) » ci-dessus.
- Jeton d'accès : 5 min (un compte désactivé perd l'accès aux API en 5 min au plus).
- Adresses : uniquement `@estin.dz` (validateur du profil utilisateur) ; seul un administrateur
  change l'adresse d'un compte. Comptes de test : `<identifiant>@estin.dz`.
- Anti force brute : 5 échecs → blocage de 1 min, doublé jusqu'à 15 min, jamais définitif.
- Réinitialisation du mot de passe par courriel (A1-04) : `resetPasswordAllowed: true` (flux natif
  Keycloak, page « Mot de passe oublié ? » du thème). Le SMTP du fichier généré pointe sur
  **Mailpit en développement uniquement** (`mailpit:1025`, sans authentification) : démarrer aussi
  un service Mailpit joignable sous le nom `mailpit` (même réseau que Keycloak), sinon l'envoi du
  courriel échoue. En staging, reconfigurer le SMTP dans la console avec le relais de l'infra —
  jamais d'identifiant dans ce JSON. `--import-realm` n'importe pas un realm déjà existant.
- Thème de connexion `estin` ([`themes/estin/`](themes/estin/login/)) : textes en français,
  message générique pour des identifiants invalides, message explicite pour un compte désactivé.
  À monter sur `/opt/keycloak/themes` (sinon : thème par défaut de Keycloak).
- Client confidentiel `estin-identity-admin` (A1-02) : compte de service de l'API des comptes et
  des rôles (A1-03), droits `view-users`, `query-users`, `manage-users`, `view-clients`,
  `query-clients` (lecture des rôles du client `estin-api` et de leurs titulaires). Aucun secret
  dans le fichier : Keycloak en génère un à l'import ; le copier depuis la console (Clients →
  `estin-identity-admin` → Credentials) dans `IDENTITY_ADMIN_CLIENT_SECRET` de l'API.
- Politique de mot de passe : 8 caractères minimum, différent de l'identifiant et de l'adresse.
  Elle s'applique aussi aux comptes importés : le mot de passe de test `estin-dev` doit la respecter,
  sinon Keycloak refuse de démarrer (`invalidPasswordMinLengthMessage`).
- `pnpm dev` (racine) démarre ce Keycloak via le script `dev` de ce dossier (podman ou docker,
  conteneur `estin-keycloak-dev`, réimporté à chaque démarrage) ; s'il tourne déjà sur le port 8080,
  rien n'est relancé.

Aucun secret dans ces fichiers : les clients de connexion sont publics, le secret du compte de service
vient de l'environnement, le seul mot de passe écrit est le mot de passe de test documenté.

## Démarrer en local

En attendant le Docker Compose de P3 :

```bash
docker run --rm -p 8080:8080 -e KC_BOOTSTRAP_ADMIN_USERNAME=admin -e KC_BOOTSTRAP_ADMIN_PASSWORD=admin -v "$PWD/platform/identity/keycloak/import:/opt/keycloak/data/import:ro" -v "$PWD/platform/identity/keycloak/themes/estin:/opt/keycloak/themes/estin:ro" quay.io/keycloak/keycloak:26.8.1 start-dev --import-realm
```

(`admin`/`admin` = console d'administration locale, développement uniquement.)
Seul le dossier `import/` est monté : Keycloak tente d'importer chaque fichier JSON qu'il y trouve.

Vérifier :

```bash
curl -s http://localhost:8080/realms/estin/.well-known/openid-configuration
```

Puis obtenir un jeton : voir [docs/comptes-de-test.md](../docs/comptes-de-test.md#4-obtenir-un-jeton-en-ligne-de-commande).

## Modifier

1. Modifier `comptes-de-test.json`, `generate-realm.mjs` ou les messages du thème.
2. `node platform/identity/keycloak/generate-realm.mjs`
3. Commiter les deux fichiers ensemble (`generate-realm.mjs` et
   `import/realm-estin-dev.json`), et le thème s'il a changé.

Les flux d'authentification et leurs configurations (`authenticationFlows`,
`authenticatorConfig`) sont générés par `generate-realm.mjs` ; ne pas éditer
`import/realm-estin-dev.json` à la main. Le test `generate-realm.mjs --check` échoue si l'export
n'est pas à jour.
