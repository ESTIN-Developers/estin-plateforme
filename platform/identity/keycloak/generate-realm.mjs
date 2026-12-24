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
