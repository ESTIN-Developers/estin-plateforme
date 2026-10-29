import { defineModule } from '@estin/shell-ui';
import { HomePage } from './pages/home-page';

/** Déclaration du module pour la coque : menu et pages sous /__module__. */
export const __moduleCamel__Module = defineModule({
  id: '__module__',
  label: '__MODULE_LABEL__',
  description: 'À compléter : une phrase qui présente le module.',
  pages: [{ path: '', title: '__MODULE_LABEL__', component: HomePage }],
});
