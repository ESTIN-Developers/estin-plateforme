import { pfeModule } from '@estin/pfe-frontend';
import { matchModulePage } from '@estin/pfe-frontend/ui';

/**
 * Page du module pour `/pfe/<segments…>` (manifeste `pfeModule`, première page déclarée qui
 * correspond), ou `undefined` : la route répond alors par la page introuvable.
 */
export const resolvePfePage = (segments: string[] = []) => matchModulePage(pfeModule, segments);
