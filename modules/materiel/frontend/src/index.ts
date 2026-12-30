import { defineModule } from '@estin/shell-ui';
import { m } from './i18n';

/** Déclaration du module pour la coque. Un chemin fixe précède le chemin paramétré de même forme. */
export const materielModule = defineModule({
  id: 'materiel',
  label: m.moduleName,
  description: m.moduleDescription,
  pages: [],
});
