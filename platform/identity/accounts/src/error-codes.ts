import { moduleErrorCode } from '@estin/shell-errors';

/** Codes d'erreur propres aux comptes et aux rôles (préfixe du périmètre `identity`). */
export const IdentityErrorCode = {
  SELF_DEACTIVATION: moduleErrorCode('identity', 'ACCOUNT_SELF_DEACTIVATION'),
  SELF_DEMOTION: moduleErrorCode('identity', 'ACCOUNT_SELF_DEMOTION'),
  ROLE_COMBINATION_INVALID: moduleErrorCode('identity', 'ROLE_COMBINATION_INVALID'),
  HEAD_MISMATCH: moduleErrorCode('identity', 'HEAD_MISMATCH'),
  LAST_ADMIN: moduleErrorCode('identity', 'LAST_ADMIN'),
} as const;

/** Alias historique de `IdentityErrorCode` (A1-02). */
export const AccountErrorCode = IdentityErrorCode;
