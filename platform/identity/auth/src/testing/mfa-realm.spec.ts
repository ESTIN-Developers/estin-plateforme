import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const keycloakDir = fileURLToPath(new URL('../../../keycloak/', import.meta.url));

const BROWSER_FLOW = 'browser-estin-mfa';
const FORMS_FLOW = `${BROWSER_FLOW} forms`;
const DEFAULT_2FA_FLOW = `${BROWSER_FLOW} Browser - Conditional 2FA`;
const ADMIN_FLOW = `${BROWSER_FLOW} MFA administration`;
const HEAD_FLOW = `${BROWSER_FLOW} MFA department-head`;
const DEV_CLI_FLOW = 'estin-dev-cli-direct-grant';

interface AuthExecution {
  authenticator?: string;
  authenticatorConfig?: string;
  authenticatorFlow: boolean;
  requirement: string;
  priority: number;
  flowAlias?: string;
}

interface AuthFlow {
  id: string;
  alias: string;
  topLevel: boolean;
  builtIn: boolean;
  authenticationExecutions: AuthExecution[];
}

interface Client {
  clientId: string;
  directAccessGrantsEnabled?: boolean;
  authenticationFlowBindingOverrides?: Record<string, string>;
}

interface Realm {
  browserFlow?: string;
  directGrantFlow?: string;
  otpPolicyType?: string;
  otpPolicyAlgorithm?: string;
  otpPolicyDigits?: number;
  otpPolicyPeriod?: number;
  otpPolicyLookAheadWindow?: number;
  otpPolicyCodeReusable?: boolean;
  authenticationFlows: AuthFlow[];
  authenticatorConfig: Array<{ alias: string; config: Record<string, string> }>;
  clients: Client[];
  users: Array<{ requiredActions?: string[] }>;
}

const realm = JSON.parse(
  readFileSync(`${keycloakDir}import/realm-estin-dev.json`, 'utf8'),
) as Realm;

const execution = (flowAlias: string, provider: string): AuthExecution => {
  const flow = realm.authenticationFlows.find((f) => f.alias === flowAlias);
  const found = flow?.authenticationExecutions.find((e) => e.authenticator === provider);
  if (!found) throw new Error(`Exécution introuvable : ${provider} dans ${flowAlias}`);
  return found;
};

const configOf = (e: AuthExecution): Record<string, string> => {
  const config = realm.authenticatorConfig.find((c) => c.alias === e.authenticatorConfig);
  if (!config) throw new Error(`Configuration introuvable : ${e.authenticatorConfig}`);
  return config.config;
};

describe('double authentification (A1-08) dans le realm', () => {
  it('lie le navigateur au flux MFA et laisse le direct grant par défaut intact', () => {
    expect(realm.browserFlow).toBe(BROWSER_FLOW);
    expect(realm.directGrantFlow ?? 'direct grant').toBe('direct grant');
    const shell = realm.clients.find((c) => c.clientId === 'estin-shell');
    expect(shell?.authenticationFlowBindingOverrides?.browser).toBeUndefined();
    // Aucun utilisateur ne porte d'action requise : l'application dépend uniquement du rôle.
    expect(realm.users.every((u) => !u.requiredActions?.length)).toBe(true);
  });

  it('configure la politique TOTP : 6 chiffres, 30 s, SHA-1, non réutilisable', () => {
    expect(realm.otpPolicyType).toBe('totp');
    expect(realm.otpPolicyAlgorithm).toBe('HmacSHA1');
    expect(realm.otpPolicyDigits).toBe(6);
    expect(realm.otpPolicyPeriod).toBe(30);
    expect(realm.otpPolicyLookAheadWindow).toBe(1);
    expect(realm.otpPolicyCodeReusable).toBe(false);
  });

  it('conserve la 2FA par défaut et ajoute un sous-flux par rôle sensible après le mot de passe', () => {
    const forms = realm.authenticationFlows.find((f) => f.alias === FORMS_FLOW);
    expect(forms?.topLevel).toBe(false);
    expect(
      forms?.authenticationExecutions.map((e) => [e.requirement, e.flowAlias ?? e.authenticator]),
    ).toEqual([
      ['REQUIRED', 'auth-username-password-form'],
      ['CONDITIONAL', DEFAULT_2FA_FLOW],
      ['CONDITIONAL', ADMIN_FLOW],
      ['CONDITIONAL', HEAD_FLOW],
    ]);

    const default2fa = realm.authenticationFlows.find((f) => f.alias === DEFAULT_2FA_FLOW);
    expect(default2fa?.authenticationExecutions.map((e) => e.authenticator)).toEqual([
      'conditional-user-configured',
      'auth-otp-form',
    ]);

    for (const alias of [ADMIN_FLOW, HEAD_FLOW]) {
      const otp = execution(alias, 'auth-otp-form');
      expect(otp.requirement).toBe('REQUIRED');
    }
  });

  it('conditionne la 2FA aux rôles client administration et department-head', () => {
    const adminRole = configOf(execution(ADMIN_FLOW, 'conditional-user-role'));
    expect(adminRole).toEqual({ condUserRole: 'estin-api.administration', negate: 'false' });

    const headRole = configOf(execution(HEAD_FLOW, 'conditional-user-role'));
    expect(headRole).toEqual({ condUserRole: 'estin-api.department-head', negate: 'false' });
  });

  it('ne déclenche la 2FA par rôle que si la 2FA par défaut n’a pas déjà joué', () => {
    for (const alias of [ADMIN_FLOW, HEAD_FLOW]) {
      const skips = realm.authenticationFlows
        .find((f) => f.alias === alias)
        ?.authenticationExecutions.filter(
          (e) => e.authenticator === 'conditional-sub-flow-executed',
        );
      expect(skips?.map(configOf)).toEqual([
        { flow_to_check: DEFAULT_2FA_FLOW, check_result: 'not-executed' },
        ...(alias === HEAD_FLOW
          ? [{ flow_to_check: ADMIN_FLOW, check_result: 'not-executed' }]
          : []),
      ]);
    }
  });

  it('laisse estin-dev-cli hors 2FA pour le développement uniquement', () => {
    const cliFlow = realm.authenticationFlows.find((f) => f.alias === DEV_CLI_FLOW);
    expect(cliFlow?.authenticationExecutions.map((e) => e.authenticator)).toEqual([
      'direct-grant-validate-username',
      'direct-grant-validate-password',
    ]);
    expect(cliFlow?.authenticationExecutions.some((e) => e.authenticator === 'auth-otp-form')).toBe(
      false,
    );

    const cli = realm.clients.find((c) => c.clientId === 'estin-dev-cli');
    expect(cli?.directAccessGrantsEnabled).toBe(true);
    expect(cli?.authenticationFlowBindingOverrides).toEqual({ direct_grant: cliFlow?.id });
    const otherGrantClients = realm.clients.filter(
      (c) => c.clientId !== 'estin-dev-cli' && c.authenticationFlowBindingOverrides?.direct_grant,
    );
    expect(otherGrantClients).toEqual([]);
  });

  it('traduit les écrans OTP du thème estin en français', () => {
    const messages = readFileSync(
      `${keycloakDir}themes/estin/login/messages/messages_fr.properties`,
      'utf8',
    );
    for (const key of [
      'loginTotpTitle',
      'loginTotpStep1',
      'loginTotpStep2',
      'loginTotpStep3',
      'loginOtpOneTime',
      'authenticatorCode',
      'invalidTotpMessage',
      'configureTotpMessage',
    ]) {
      expect(messages).toMatch(new RegExp(`^${key}=`, 'm'));
    }
    expect(messages).toContain('Code de vérification invalide.');
  });
});
