import { Alert, Button, TextField } from '@estin/shell-ui';
import { ALLOWED_EMAIL_DOMAIN, EMAIL_CHECK_MESSAGES } from '@estin/identity-core';
import { DEFAULT_PATHS } from '../config';
import { loginErrorMessage } from '../login-errors';

export interface LoginFormProps {
  /** Valeur du paramètre `erreur` de l'adresse (`/connexion?erreur=domain`). */
  error?: string | undefined;
  /** Valeur du paramètre `retour` : page demandée avant la connexion. */
  returnTo?: string | undefined;
  /** Route de connexion ; par défaut `/connexion/demarrer`. */
  action?: string;
}

const FIELD_ERRORS = new Set<string>(Object.keys(EMAIL_CHECK_MESSAGES));

/**
 * Formulaire de connexion (composant serveur, sans JavaScript côté navigateur) :
 * l'adresse est vérifiée par le serveur, puis la saisie du mot de passe se fait chez Keycloak.
 */
export function LoginForm({ error, returnTo, action = DEFAULT_PATHS.login }: LoginFormProps) {
  const message = loginErrorMessage(error);
  const fieldError = error && FIELD_ERRORS.has(error) ? message : undefined;
  return (
    <form method="post" action={action} className="identity-login-form" noValidate>
      {message && !fieldError && <Alert tone="error">{message}</Alert>}
      <TextField
        label="Adresse électronique"
        name="email"
        type="email"
        autoComplete="username"
        hint={`Votre adresse @${ALLOWED_EMAIL_DOMAIN}`}
        placeholder={`prenom.nom@${ALLOWED_EMAIL_DOMAIN}`}
        required
        error={fieldError}
      />
      {returnTo && <input type="hidden" name="retour" value={returnTo} />}
      <Button type="submit">Continuer</Button>
    </form>
  );
}
