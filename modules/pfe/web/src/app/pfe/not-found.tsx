import type { Metadata } from 'next';
import { StateBlock } from '../../frame/state-block';
import { HOME_HREF } from '../../frame/menu';

export const metadata: Metadata = { title: 'Page introuvable' };

/** Page inconnue sous `/pfe` : rendue dans l'espace, avec son menu. */
export default function PfeNotFound() {
  return (
    <StateBlock
      title="Cette page n'existe pas"
      actions={
        <a className="btn btn-primary" href={HOME_HREF}>
          Revenir à mon espace
        </a>
      }
    >
      <p>
        L&apos;adresse est peut-être incomplète, ou le dossier a été archivé. Vérifiez la cote PFE
        dans l&apos;adresse.
      </p>
    </StateBlock>
  );
}
