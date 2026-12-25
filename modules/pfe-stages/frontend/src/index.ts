import { defineModule } from '@estin/shell-ui';
import { HomePage } from './pages/home-page';

/** Déclaration du module pour la coque : menu et pages sous /pfe-stages. */
export const pfeStagesModule = defineModule({
  id: 'pfe-stages',
  label: 'PFE et stages',
  description: 'Projets de fin d’études et stages, des sujets à l’archivage.',
  pages: [{ path: '', title: 'PFE et stages', component: HomePage }],
});
