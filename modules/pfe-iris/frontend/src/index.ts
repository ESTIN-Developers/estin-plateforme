import { defineModule } from '@estin/shell-ui';
import { HomePage } from './pages/home-page';

/** Déclaration du module pour la coque : menu et pages sous /pfe-iris. */
export const pfeIrisModule = defineModule({
  id: 'pfe-iris',
  label: 'PFE IRIS',
  description: 'À compléter : une phrase qui présente le module.',
  pages: [{ path: '', title: 'PFE IRIS', component: HomePage }],
});
