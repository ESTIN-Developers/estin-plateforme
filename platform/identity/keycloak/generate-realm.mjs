// Génère import/realm-estin-dev.json à partir de comptes-de-test.json et du référentiel de P2.
// Usage : node platform/identity/keycloak/generate-realm.mjs [--check]
//   --check : ne réécrit rien, échoue si l'export n'est pas à jour (utilisé par les tests).
// Aucune dépendance : Node.js seul. Ne jamais y mettre de vrai secret.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

// Domaine unique des comptes (A1-01) : même règle que ALLOWED_EMAIL_DOMAIN dans @estin/identity-core.
const EMAIL_DOMAIN = 'estin.dz';
const EMAIL_PATTERN = '^[A-Za-z0-9._%+-]+@estin\\.dz$';
// Adresse de connexion des comptes de test : <person_id>@estin.dz. On n'invente pas d'adresse
// « prenom.nom@estin.dz » : elle pourrait appartenir à une vraie personne (loi 18-07).
const loginEmail = (personId) => `${personId}@${EMAIL_DOMAIN}`;
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const { password, accounts: declared } = readJson(join(here, 'comptes-de-test.json'));

// P2 est la source de vérité des personnes et des départements (principe n° 4 du cadre) :
// on lit son jeu de données, on ne le recopie pas.
const coreData = join(here, '..', '..', 'core-data', 'data');
const people = new Map(
  [...readJson(join(coreData, 'students.json')), ...readJson(join(coreData, 'teachers.json'))].map(
    (p) => [p.id, p],
  ),
);
const departments = readJson(join(coreData, 'departments.json'));
const headOf = new Map(departments.map((d) => [d.headTeacherId, d.id]));

const problems = [];
const accounts = declared.map((a) => {
  const person = people.get(a.personId);
  if (/^(etu|ens)-/.test(a.personId)) {
    if (!person) {
      problems.push(`${a.personId} : absent du référentiel de P2.`);
      return a;
    }
    const isHead = a.roles.includes('department-head');
    if (isHead !== headOf.has(a.personId)) {
      problems.push(
        `${a.personId} : rôle department-head incohérent avec departments.json (headTeacherId).`,
      );
    }
    return {
      ...a,
      firstName: person.firstName,
      lastName: person.lastName,
      email: loginEmail(a.personId),
      departmentId: person.departmentId,
    };
  }
  if (person) problems.push(`${a.personId} : a une fiche P2, ne pas redéfinir son nom ici.`);
  return { ...a, email: loginEmail(a.personId), departmentId: null };
});
if (problems.length) {
  console.error(`Comptes de test non alignés sur le référentiel P2 :\n- ${problems.join('\n- ')}`);
  process.exit(1);
}

const API_CLIENT = 'estin-api';
// Compte de service de l'API des comptes (A1-02, @estin/identity-accounts).
const ADMIN_CLIENT = 'estin-identity-admin';
const ROLES = {
  student: 'Étudiant',
  teacher: 'Enseignant',
  administration: 'Administration',
  'department-head': 'Chef de département',
};

const tokenClaim = {
  'access.token.claim': 'true',
  'id.token.claim': 'true',
  'userinfo.token.claim': 'true',
  'introspection.token.claim': 'true',
};

const attributeMapper = (attribute) => ({
  name: attribute,
  protocol: 'openid-connect',
  protocolMapper: 'oidc-usermodel-attribute-mapper',
  consentRequired: false,
  config: {
    'user.attribute': attribute,
    'claim.name': attribute,
    'jsonType.label': 'String',
    ...tokenClaim,
  },
});

// Claims contractuels (voir docs/format-jwt.md), posés sur chaque client qui émet des jetons.
const estinMappers = [
  attributeMapper('person_id'),
  attributeMapper('department_id'),
  {
    name: 'roles',
    protocol: 'openid-connect',
    protocolMapper: 'oidc-usermodel-client-role-mapper',
    consentRequired: false,
    config: {
      'usermodel.clientRoleMapping.clientId': API_CLIENT,
      'claim.name': 'roles',
      'jsonType.label': 'String',
      multivalued: 'true',
      ...tokenClaim,
    },
  },
  {
    name: 'audience-estin-api',
    protocol: 'openid-connect',
    protocolMapper: 'oidc-audience-mapper',
    consentRequired: false,
    config: {
      'included.client.audience': API_CLIENT,
      'access.token.claim': 'true',
      'id.token.claim': 'false',
      'introspection.token.claim': 'true',
    },
  },
];

const builtin = (name, validations, extra = {}) => ({
  name,
  displayName: `\${${name}}`,
  validations,
  permissions: { view: ['admin', 'user'], edit: ['admin', 'user'] },
  multivalued: false,
  ...extra,
});

const userProfile = {
  attributes: [
    builtin('username', {
      length: { min: 3, max: 255 },
      'username-prohibited-characters': {},
      'up-username-not-idn-homograph': {},
    }),
    builtin(
      'email',
      {
        email: {},
        length: { max: 254 },
        pattern: {
          pattern: EMAIL_PATTERN,
          'error-message': `Seules les adresses @${EMAIL_DOMAIN} sont acceptées.`,
        },
      },
      // L'adresse est l'identifiant de connexion : seul un administrateur la change (A1-02).
      { required: { roles: ['user'] }, permissions: { view: ['admin', 'user'], edit: ['admin'] } },
    ),
    builtin(
      'firstName',
      { length: { max: 255 }, 'person-name-prohibited-characters': {} },
      { required: { roles: ['user'] } },
    ),
    builtin(
      'lastName',
      { length: { max: 255 }, 'person-name-prohibited-characters': {} },
      { required: { roles: ['user'] } },
    ),
    {
      name: 'person_id',
      displayName: 'Identifiant ESTIN',
      validations: {
        pattern: {
          pattern: '^(etu|ens|adm|tst)-[0-9]{4}$',
          'error-message': 'Identifiant attendu : etu-0001, ens-0001, adm-0001…',
        },
      },
      permissions: { view: ['admin', 'user'], edit: ['admin'] },
      multivalued: false,
    },
    {
      name: 'department_id',
      displayName: 'Département',
      validations: {
        pattern: {
          pattern: '^dep-[a-z0-9]+$',
          'error-message': 'Identifiant attendu : dep-0001, dep-0002…',
        },
      },
      permissions: { view: ['admin', 'user'], edit: ['admin'] },
      multivalued: false,
    },
  ],
};

const users = accounts.map((a) => ({
  username: a.personId,
  enabled: a.enabled !== false,
  email: a.email,
  emailVerified: true,
  firstName: a.firstName,
  lastName: a.lastName,
  attributes: {
    person_id: [a.personId],
    ...(a.departmentId ? { department_id: [a.departmentId] } : {}),
  },
  credentials: [{ type: 'password', value: password, temporary: false }],
  ...(a.roles.length ? { clientRoles: { [API_CLIENT]: a.roles } } : {}),
}));

// Double authentification (A1-08) : TOTP natif Keycloak obligatoire pour les rôles sensibles.
// Le flux « browser » intégré n'est pas modifiable : on le reconstruit pour ajouter, après la
// vérification du mot de passe, un sous-flux conditionnel par rôle sensible qui impose l'OTP
// (Keycloak déclenche l'enrôlement CONFIGURE_TOTP si l'utilisateur n'a pas encore de facteur).
// Les identifiants sont fixes pour que l'export généré reste déterministe (`--check`).
const MFA_BROWSER_FLOW = 'browser-estin-mfa';
const MFA_FORMS_FLOW = `${MFA_BROWSER_FLOW} forms`;
const MFA_DEFAULT_2FA_FLOW = `${MFA_BROWSER_FLOW} Browser - Conditional 2FA`;
const MFA_ADMIN_FLOW = `${MFA_BROWSER_FLOW} MFA administration`;
const MFA_HEAD_FLOW = `${MFA_BROWSER_FLOW} MFA department-head`;
const DEV_CLI_DIRECT_GRANT_FLOW = 'estin-dev-cli-direct-grant';
const DEV_CLI_DIRECT_GRANT_FLOW_ID = '00000000-0007-4000-8000-000000000006';
const mfaId = (sequence) => `00000000-0007-4000-8000-${String(sequence).padStart(12, '0')}`;

const mfaConfigs = [
  {
    id: mfaId(11),
    alias: 'estin-mfa-role-administration',
    config: { condUserRole: `${API_CLIENT}.administration`, negate: 'false' },
  },
  {
    id: mfaId(12),
    alias: 'estin-mfa-role-department-head',
    config: { condUserRole: `${API_CLIENT}.department-head`, negate: 'false' },
  },
  {
    id: mfaId(13),
    alias: 'estin-mfa-skip-default-admin',
    config: { flow_to_check: MFA_DEFAULT_2FA_FLOW, check_result: 'not-executed' },
  },
  {
    id: mfaId(14),
    alias: 'estin-mfa-skip-default-head',
    config: { flow_to_check: MFA_DEFAULT_2FA_FLOW, check_result: 'not-executed' },
  },
  {
    id: mfaId(15),
    alias: 'estin-mfa-skip-admin-head',
    config: { flow_to_check: MFA_ADMIN_FLOW, check_result: 'not-executed' },
  },
];

const authenticatorExecution = (authenticator, requirement, priority, config) => ({
  authenticator,
  ...(config ? { authenticatorConfig: config } : {}),
  authenticatorFlow: false,
  requirement,
  priority,
  autheticatorFlow: false,
  userSetupAllowed: false,
});

const subFlowExecution = (flowAlias, requirement, priority) => ({
  authenticatorFlow: true,
  requirement,
  priority,
  autheticatorFlow: true,
  flowAlias,
  userSetupAllowed: false,
});

const authenticationFlows = [
  {
    id: mfaId(1),
    alias: MFA_BROWSER_FLOW,
    description:
      'Connexion navigateur ESTIN avec double authentification pour les rôles sensibles (A1-08)',
    providerId: 'basic-flow',
    topLevel: true,
    builtIn: false,
    authenticationExecutions: [
      authenticatorExecution('auth-cookie', 'ALTERNATIVE', 10),
      authenticatorExecution('auth-spnego', 'DISABLED', 20),
      authenticatorExecution('identity-provider-redirector', 'ALTERNATIVE', 25),
      subFlowExecution(MFA_FORMS_FLOW, 'ALTERNATIVE', 30),
    ],
  },
  {
    id: mfaId(2),
    alias: MFA_FORMS_FLOW,
    description: 'Identification puis double authentification conditionnelle par rôle (A1-08)',
    providerId: 'basic-flow',
    topLevel: false,
    builtIn: false,
    authenticationExecutions: [
      authenticatorExecution('auth-username-password-form', 'REQUIRED', 10),
      subFlowExecution(MFA_DEFAULT_2FA_FLOW, 'CONDITIONAL', 20),
      subFlowExecution(MFA_ADMIN_FLOW, 'CONDITIONAL', 30),
      subFlowExecution(MFA_HEAD_FLOW, 'CONDITIONAL', 40),
    ],
  },
  {
    id: mfaId(3),
    alias: MFA_DEFAULT_2FA_FLOW,
    description: 'OTP pour les utilisateurs qui ont déjà configuré un facteur',
    providerId: 'basic-flow',
    topLevel: false,
    builtIn: false,
    authenticationExecutions: [
      authenticatorExecution('conditional-user-configured', 'REQUIRED', 10),
      authenticatorExecution('auth-otp-form', 'REQUIRED', 20),
    ],
  },
  {
    id: mfaId(4),
    alias: MFA_ADMIN_FLOW,
    description: '2FA obligatoire pour le rôle administration (enrôlement TOTP si nécessaire)',
    providerId: 'basic-flow',
    topLevel: false,
    builtIn: false,
    authenticationExecutions: [
      authenticatorExecution(
        'conditional-user-role',
        'REQUIRED',
        10,
        'estin-mfa-role-administration',
      ),
      authenticatorExecution(
        'conditional-sub-flow-executed',
        'REQUIRED',
        20,
        'estin-mfa-skip-default-admin',
      ),
      authenticatorExecution('auth-otp-form', 'REQUIRED', 30),
    ],
  },
  {
    id: mfaId(5),
    alias: MFA_HEAD_FLOW,
    description: '2FA obligatoire pour le rôle department-head (enrôlement TOTP si nécessaire)',
    providerId: 'basic-flow',
    topLevel: false,
    builtIn: false,
    authenticationExecutions: [
      authenticatorExecution(
        'conditional-user-role',
        'REQUIRED',
        10,
        'estin-mfa-role-department-head',
      ),
      authenticatorExecution(
        'conditional-sub-flow-executed',
        'REQUIRED',
        20,
        'estin-mfa-skip-default-head',
      ),
      authenticatorExecution(
        'conditional-sub-flow-executed',
        'REQUIRED',
        30,
        'estin-mfa-skip-admin-head',
      ),
      authenticatorExecution('auth-otp-form', 'REQUIRED', 40),
    ],
  },
  {
    // Outil de développement uniquement : le client est public et n'existe qu'en dev/staging.
    // Le flux « direct grant » par défaut exige l'OTP dès qu'un utilisateur en a configuré un ;
    // ce flux dédié garde les scripts et tests curl utilisables (jamais en production).
    id: DEV_CLI_DIRECT_GRANT_FLOW_ID,
    alias: DEV_CLI_DIRECT_GRANT_FLOW,
    description: 'Direct grant de développement sans OTP (réservé au client estin-dev-cli)',
    providerId: 'basic-flow',
    topLevel: true,
    builtIn: false,
    authenticationExecutions: [
      authenticatorExecution('direct-grant-validate-username', 'REQUIRED', 10),
      authenticatorExecution('direct-grant-validate-password', 'REQUIRED', 20),
    ],
  },
];

const realm = {
  realm: 'estin',
  displayName: 'ESTIN — développement',
  enabled: true,
  sslRequired: 'external',
  registrationAllowed: false,
  loginWithEmailAllowed: true,
  duplicateEmailsAllowed: false,
  // Réinitialisation du mot de passe par courriel (A1-04) : flux natif Keycloak, page
  // « Mot de passe oublié ? » du thème estin, lien envoyé par courriel. Aucun mot de passe
  // ne transite par la coque ni par nos API (ADR-0005, ADR-0006).
  resetPasswordAllowed: true,
  editUsernameAllowed: false,
  // Anti force brute (A1-01) : après 5 échecs, blocage temporaire de 1 min, doublé à chaque
  // nouvel échec jusqu'à 15 min ; compteur remis à zéro après 12 h sans échec. Jamais définitif.
  bruteForceProtected: true,
  permanentLockout: false,
  failureFactor: 5,
  waitIncrementSeconds: 60,
  maxFailureWaitSeconds: 900,
  maxDeltaTimeSeconds: 43200,
  quickLoginCheckMilliSeconds: 1000,
  minimumQuickLoginWaitSeconds: 60,
  // Mots de passe choisis par les utilisateurs (après le mot de passe provisoire, A1-02).
  passwordPolicy: 'length(8) and notUsername(undefined) and notEmail(undefined)',
  // Double authentification (A1-08) : flux navigateur avec OTP pour les rôles sensibles.
  // Le flux « direct grant » (estin-dev-cli) reste inchangé : contournement de développement.
  browserFlow: MFA_BROWSER_FLOW,
  otpPolicyType: 'totp',
  otpPolicyAlgorithm: 'HmacSHA1',
  otpPolicyDigits: 6,
  otpPolicyLookAheadWindow: 1,
  otpPolicyPeriod: 30,
  otpPolicyCodeReusable: false,
  // 5 min : un compte désactivé perd l'accès aux API au plus tard 5 min après (A1-02).
  accessTokenLifespan: 300,
  // Thème de P1 (keycloak/themes/estin) : messages en français. S'il n'est pas monté,
  // Keycloak se rabat sur son thème par défaut.
  loginTheme: 'estin',
  ssoSessionIdleTimeout: 3600,
  ssoSessionMaxLifespan: 36000,
  internationalizationEnabled: true,
  supportedLocales: ['fr'],
  defaultLocale: 'fr',
  // SMTP du realm — DÉVELOPPEMENT UNIQUEMENT : Mailpit (service du Docker Compose de P3, sans
  // authentification) capture les courriels adressés aux comptes fictifs @estin.dz (loi 18-07).
  // En staging, le SMTP est reconfiguré dans la console Keycloak avec le relais fourni par
  // l'infra ESTIN : aucun hôte réel ni identifiant ne doit être commité ici.
  smtpServer: {
    host: 'mailpit',
    port: '1025',
    from: 'no-reply@estin.dz',
    ssl: 'false',
    starttls: 'false',
    auth: 'false',
  },
  roles: {
    client: {
      [API_CLIENT]: Object.entries(ROLES).map(([name, description]) => ({
        name,
        description,
        composite: false,
        clientRole: true,
      })),
    },
  },
  clients: [
    {
      clientId: API_CLIENT,
      name: 'API ESTIN (audience et rôles)',
      description: "Ne délivre pas de jetons : porte les rôles applicatifs et sert d'audience.",
      enabled: true,
      bearerOnly: true,
      publicClient: false,
      standardFlowEnabled: false,
      directAccessGrantsEnabled: false,
      serviceAccountsEnabled: false,
      protocol: 'openid-connect',
    },
    {
      clientId: 'estin-shell',
      name: 'Coque ESTIN (Next.js)',
      enabled: true,
      publicClient: true,
      standardFlowEnabled: true,
      implicitFlowEnabled: false,
      directAccessGrantsEnabled: false,
      serviceAccountsEnabled: false,
      protocol: 'openid-connect',
      rootUrl: 'http://localhost:3000',
      // 3000 : Next.js en direct ; 8000 : derrière Caddy (docker-compose de P3).
      redirectUris: ['http://localhost:3000/*', 'http://localhost:8000/*'],
      webOrigins: ['+'],
      attributes: {
        'pkce.code.challenge.method': 'S256',
        'post.logout.redirect.uris': 'http://localhost:3000/*##http://localhost:8000/*',
      },
      fullScopeAllowed: true,
      protocolMappers: estinMappers,
    },
    {
      clientId: 'pfe-gis',
      name: "PFE (application de l'équipe GIS)",
      description:
        'Application hébergée hors de la coque : même session SSO, échange du code côté serveur.',
      enabled: true,
      publicClient: true,
      standardFlowEnabled: true,
      implicitFlowEnabled: false,
      directAccessGrantsEnabled: false,
      serviceAccountsEnabled: false,
      protocol: 'openid-connect',
      redirectUris: [
        'https://pfe-estin-production.up.railway.app/sign-in/platform',
        'http://localhost:8097/sign-in/platform',
      ],
      webOrigins: [],
      attributes: { 'pkce.code.challenge.method': 'S256' },
      fullScopeAllowed: true,
      protocolMappers: estinMappers,
    },
    {
      clientId: 'estin-dev-cli',
      name: 'Outils de développement (curl, tests)',
      description: 'Développement et tests uniquement : mot de passe direct. Jamais en production.',
      enabled: true,
      publicClient: true,
      standardFlowEnabled: false,
      implicitFlowEnabled: false,
      directAccessGrantsEnabled: true,
      serviceAccountsEnabled: false,
      protocol: 'openid-connect',
      fullScopeAllowed: true,
      authenticationFlowBindingOverrides: { direct_grant: DEV_CLI_DIRECT_GRANT_FLOW_ID },
      protocolMappers: estinMappers,
    },
    {
      clientId: ADMIN_CLIENT,
      name: 'API des comptes (compte de service)',
      description:
        "Utilisé par @estin/identity-accounts pour gérer les comptes (A1-02). Aucun flux de connexion d'utilisateur.",
      enabled: true,
      publicClient: false,
      clientAuthenticatorType: 'client-secret',
      // Pas de secret dans le fichier : Keycloak en tire un au hasard à l'import. Pour activer
      // l'API des comptes, le copier depuis la console (Clients → estin-identity-admin →
      // Credentials) dans IDENTITY_ADMIN_CLIENT_SECRET de l'API.
      standardFlowEnabled: false,
      implicitFlowEnabled: false,
      directAccessGrantsEnabled: false,
      serviceAccountsEnabled: true,
      protocol: 'openid-connect',
      fullScopeAllowed: false,
    },
  ],
  users: [
    ...users,
    {
      // Droits minimaux : lire, chercher et gérer les utilisateurs du realm, rien d'autre.
      username: `service-account-${ADMIN_CLIENT}`,
      enabled: true,
      serviceAccountClientId: ADMIN_CLIENT,
      clientRoles: {
        'realm-management': [
          'view-users',
          'query-users',
          'manage-users',
          'view-clients',
          'query-clients',
        ],
      },
    },
  ],
  authenticationFlows,
  authenticatorConfig: mfaConfigs,
  components: {
    'org.keycloak.userprofile.UserProfileProvider': [
      {
        providerId: 'declarative-user-profile',
        subComponents: {},
        config: { 'kc.user.profile.config': [JSON.stringify(userProfile)] },
      },
    ],
  },
};

const target = join(here, 'import', 'realm-estin-dev.json');
const content = JSON.stringify(realm, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (readFileSync(target, 'utf8').replace(/\r\n/g, '\n') !== content) {
    console.error(
      "import/realm-estin-dev.json n'est pas à jour : lancer node platform/identity/keycloak/generate-realm.mjs",
    );
    process.exit(1);
  }
  console.log(
    `import/realm-estin-dev.json à jour : ${users.length} comptes alignés sur le référentiel P2.`,
  );
} else {
  writeFileSync(target, content);
  console.log(`import/realm-estin-dev.json généré : ${users.length} comptes.`);
}
