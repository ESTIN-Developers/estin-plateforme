import { Button } from '@estin/shell-ui';
import { DEFAULT_PATHS } from '../config';

export interface LogoutButtonProps {
  /** Route de déconnexion ; par défaut `/deconnexion`. */
  action?: string;
}

/** Bouton de déconnexion : un formulaire POST (un lien GET pourrait être déclenché par un autre site). */
export function LogoutButton({ action = DEFAULT_PATHS.logout }: LogoutButtonProps) {
  return (
    <form method="post" action={action}>
      <Button type="submit" variant="secondary">
        Se déconnecter
      </Button>
    </form>
  );
}
