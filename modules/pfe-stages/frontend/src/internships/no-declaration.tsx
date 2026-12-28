import { Alert } from '@estin/shell-ui';
import { pagePath } from '../lib/paths';
import type { Internship } from './types';

/** Pourquoi l'étudiant ne peut pas déclarer : pas d'affectation, ou une déclaration tient déjà. */
export function NoDeclaration({ open }: { open: Internship | undefined }) {
  if (!open) {
    return (
      <Alert>
        La déclaration de stage s’ouvre une fois que vous êtes affecté à un sujet de PFE.{' '}
        <a href={pagePath('/sujets')}>Voir les sujets</a>
      </Alert>
    );
  }
  return (
    <Alert>
      {open.status === 'approved'
        ? 'Votre stage est validé : un PFE ne compte qu’un seul stage (convention, art. 10).'
        : 'Une déclaration attend déjà la décision de la scolarité : corrigez-la, ou retirez-la pour en faire une autre.'}{' '}
      <a href={pagePath(`/stages/${open.id}`)}>Voir la déclaration</a>
    </Alert>
  );
}
