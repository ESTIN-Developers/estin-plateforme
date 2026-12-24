import { defineModule } from '@estin/shell-ui';
import { PFE_PAGES } from './pages';
import { withSpace } from './space/with-space';

/** Déclaration du module pour la coque : entrée « PFE » du menu et pages sous /pfe, par rôle. */
export const pfeModule = defineModule({
  id: 'pfe',
  label: 'PFE',
  description: "Projets de fin d'études\u00a0: sujets, candidatures, dossiers et soutenances.",
  pages: PFE_PAGES.map(withSpace),
});
