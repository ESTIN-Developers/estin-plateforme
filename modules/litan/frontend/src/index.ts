import { defineModule } from '@estin/shell-ui';
import { LITAN_PAGES } from './pages';
import { withSpace } from './space/with-space';

/** Déclaration du module « Matériel LITAN » pour la coque P3 (menu + pages sous /litan). */
export const litanModule = defineModule({
  id: 'litan',
  label: 'Matériel LITAN',
  description:
    'Gestion du matériel du laboratoire LITAN : inventaire, stock de composants, emprunts, maintenance et demandes internes.',
  pages: LITAN_PAGES.map(withSpace),
});
