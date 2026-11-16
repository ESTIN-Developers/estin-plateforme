// Génère import/realm-estin-dev.json à partir de comptes-de-test.json et du référentiel de P2.
// Usage : node platform/identity/keycloak/generate-realm.mjs [--check]
//   --check : ne réécrit rien, échoue si l'export n'est pas à jour (utilisé par les tests).
// Aucune dépendance : Node.js seul. Ne jamais y mettre de vrai secret.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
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
      email: person.institutionalEmail,
      departmentId: person.departmentId,
    };
  }
  if (person) problems.push(`${a.personId} : a une fiche P2, ne pas redéfinir son nom ici.`);
  return { ...a, departmentId: null };
});
if (problems.length) {
  console.error(`Comptes de test non alignés sur le référentiel P2 :\n- ${problems.join('\n- ')}`);
  process.exit(1);
}

const API_CLIENT = 'estin-api';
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
    builtin('email', { email: {}, length: { max: 255 } }, { required: { roles: ['user'] } }),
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
          'error-message': 'Identifiant attendu : dep-cp, dep-ia…',
        },
      },
      permissions: { view: ['admin', 'user'], edit: ['admin'] },
      multivalued: false,
    },
  ],
};

const users = accounts.map((a) => ({
  username: a.personId,
  enabled: true,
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
  resetPasswordAllowed: false,
  editUsernameAllowed: false,
  bruteForceProtected: false,
  accessTokenLifespan: 900,
  ssoSessionIdleTimeout: 3600,
  ssoSessionMaxLifespan: 36000,
  internationalizationEnabled: true,
  supportedLocales: ['fr'],
  defaultLocale: 'fr',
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
  ],
  users,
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
