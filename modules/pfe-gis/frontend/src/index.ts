import { defineModule } from '@estin/shell-ui';
import { HomePage } from './pages/home-page';

/** Déclaration du module pour la coque : menu et page sous /pfe-gis. */
export const pfeGisModule = defineModule({
  id: 'pfe-gis',
  label: 'PFE (équipe GIS)',
  description: 'Sujets, candidatures, affectations et soutenances : application de l’équipe GIS.',
  pages: [{ path: '', title: 'PFE (équipe GIS)', component: HomePage }],
});
