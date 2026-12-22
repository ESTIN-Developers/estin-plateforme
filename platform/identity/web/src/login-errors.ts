import { EMAIL_CHECK_MESSAGES } from '@estin/identity-core';

/**
 * Codes d'erreur de connexion passés à la page de connexion (`/connexion?erreur=<code>`).
 * Le code seul transite dans l'adresse : jamais l'adresse électronique ni un détail technique.
 */
export const LOGIN_ERROR_MESSAGES = {
  ...EMAIL_CHECK_MESSAGES,
  /** Keycloak a refusé ou interrompu la connexion (annulation, erreur du serveur d'identité). */
  refused: "La connexion n'a pas abouti. Veuillez réessayer.",
  /** Demande de connexion trop ancienne, ou ouverte dans un autre navigateur. */
  expired: 'Votre demande de connexion a expiré. Veuillez recommencer.',
  /** Session terminée (déconnexion ailleurs, compte désactivé, durée maximale atteinte). */
  'session-ended': 'Votre session a pris fin. Veuillez vous reconnecter.',
  /** Serveur d'identité injoignable. */
  unavailable: "Le service d'identité est momentanément indisponible. Réessayez dans un instant.",
} as const;

export type LoginErrorCode = keyof typeof LOGIN_ERROR_MESSAGES;

/** Message affichable pour un code reçu dans l'adresse ; `undefined` si le code est inconnu. */
export function loginErrorMessage(code: unknown): string | undefined {
  return typeof code === 'string' && Object.hasOwn(LOGIN_ERROR_MESSAGES, code)
    ? LOGIN_ERROR_MESSAGES[code as LoginErrorCode]
    : undefined;
}
