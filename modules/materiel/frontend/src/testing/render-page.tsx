import { render } from '@testing-library/react';
import { matchModulePage } from '@estin/shell-ui';
import { materielModule } from '../index';

/** Affiche une page comme la coque : résolution du chemin dans le manifeste, puis rendu. */
export function renderPage(path: string): void {
  const [pathname = '', search = ''] = path.split('?');
  window.history.replaceState(null, '', `/materiel/${path}`);
  const match = matchModulePage(materielModule, pathname.split('/').filter(Boolean));
  if (!match) throw new Error(`Page inconnue : ${pathname}${search}`);
  const Page = match.page.component;
  render(<Page params={match.params} />);
}
