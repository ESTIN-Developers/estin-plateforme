import type { Metadata } from 'next';
import { PublicFrame } from '../frame/public-frame';
import { StateBlock } from '../frame/state-block';

export const metadata: Metadata = { title: 'Page introuvable' };

/** Adresse inconnue hors de `/pfe` : coquille publique (ancienne application : `Introuvable`). */
export default function NotFound() {
  return (
    <PublicFrame>
      <StateBlock
        title="Cette page n'existe pas"
        actions={
          <a className="btn btn-primary" href="/">
            Revenir à mon espace
          </a>
        }
      >
        <p>L&apos;adresse est peut-être incomplète. Vérifiez-la, ou revenez à votre espace.</p>
      </StateBlock>
    </PublicFrame>
  );
}
