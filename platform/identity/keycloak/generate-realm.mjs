// Génère import/realm-estin-dev.json à partir de comptes-de-test.json.
// Usage : node platform/identity/keycloak/generate-realm.mjs
// Aucune dépendance : Node.js seul. Ne jamais y mettre de vrai secret.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const { password, accounts } = JSON.parse(readFileSync(join(here, 'comptes-de-test.json'), 'utf8'));

const API_CLIENT = 'estin-api';
const ROLES = {
  student: 'Étudiant',
  teacher: 'Enseignant',
  administration: 'Administration',
  'department-head': 'Chef de département',
};

const tokenClaim = { 'access.token.claim': 'true', 'id.token.claim': 'true', 'userinfo.token.claim': 'true', 'introspection.token.claim': 'true' };

const attributeMapper = (attribute) => ({
  name: attribute,
  protocol: 'openid-connect',
  protocolMapper: 'oidc-usermodel-attribute-mapper',
  consentRequired: false,
  config: { 'user.attribute': attribute, 'claim.name': attribute, 'jsonType.label': 'String', ...tokenClaim },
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
    config: { 'included.client.audience': API_CLIENT, 'access.token.claim': 'true', 'id.token.claim': 'false', 'introspection.token.claim': 'true' },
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
    builtin('username', { length: { min: 3, max: 255 }, 'username-prohibited-characters': {}, 'up-username-not-idn-homograph': {} }),
    builtin('email', { email: {}, length: { max: 255 } }, { required: { roles: ['user'] } }),
    builtin('firstName', { length: { max: 255 }, 'person-name-prohibited-characters': {} }, { required: { roles: ['user'] } }),
    builtin('lastName', { length: { max: 255 }, 'person-name-prohibited-characters': {} }, { required: { roles: ['user'] } }),
    {
      name: 'person_id',
      displayName: 'Identifiant ESTIN',
      validations: { pattern: { pattern: '^(etu|ens|adm|tst)-[0-9]{4}$', 'error-message': 'Identifiant attendu : etu-0001, ens-0001, adm-0001…' } },
      permissions: { view: ['admin', 'user'], edit: ['admin'] },
      multivalued: false,
    },
    {
      name: 'department_id',
      displayName: 'Département',
      validations: { pattern: { pattern: '^dep-[0-9]{4}$', 'error-message': 'Identifiant attendu : dep-0001…' } },
      permissions: { view: ['admin', 'user'], edit: ['admin'] },
      multivalued: false,
    },
  ],
};

const users = accounts.map((a) => ({
  username: a.personId,
  enabled: true,
  email: `${a.personId}@estin.test`,
  emailVerified: true,
  firstName: a.firstName,
  lastName: a.lastName,
  attributes: { person_id: [a.personId], ...(a.departmentId ? { department_id: [a.departmentId] } : {}) },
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
      [API_CLIENT]: Object.entries(ROLES).map(([name, description]) => ({ name, description, composite: false, clientRole: true })),
    },
  },
  clients: [
    {
      clientId: API_CLIENT,
      name: 'API ESTIN (audience et rôles)',
      description: 'Ne délivre pas de jetons : porte les rôles applicatifs et sert d\'audience.',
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
      redirectUris: ['http://localhost:3000/*', 'http://localhost/*'],
      webOrigins: ['+'],
      attributes: { 'pkce.code.challenge.method': 'S256', 'post.logout.redirect.uris': 'http://localhost:3000/*##http://localhost/*' },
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
      { providerId: 'declarative-user-profile', subComponents: {}, config: { 'kc.user.profile.config': [JSON.stringify(userProfile)] } },
    ],
  },
};

writeFileSync(join(here, 'import', 'realm-estin-dev.json'), JSON.stringify(realm, null, 2) + '\n');
console.log(`import/realm-estin-dev.json généré : ${users.length} comptes.`);
