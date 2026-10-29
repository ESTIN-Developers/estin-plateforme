import { defineModule } from '@estin/shell-ui';
import { HomePage } from './pages/home-page';

/** Déclaration du module pour la coque : menu et pages sous /hello. */
export const helloModule = defineModule({
  id: 'hello',
  label: 'Hello module',
  description: 'Module de démonstration du gabarit de P3.',
  pages: [{ path: '', title: 'Hello module', component: HomePage }],
});
