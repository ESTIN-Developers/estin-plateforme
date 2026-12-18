import { HOME_HREF } from './menu';
import { StateBlock } from './state-block';

/** Titre de l'onglet d'un accès refusé (`/acces-refuse` et page d'un autre espace). */
export const ACCESS_DENIED_TITLE = 'Accès refusé';

/** Règle des espaces, commune à `/acces-refuse` et à une page d'un autre espace. */
export const SPACE_RULE =
  'Chaque espace est réservé à son profil : étudiant, enseignant ou scolarité.';

/** Recours, commun à `/acces-refuse` et à une page d'un autre espace. */
export const ACCESS_HELP = "Si vous pensez que c'est une erreur, adressez-vous à la scolarité.";

/**
 * Page d'un autre espace ouverte par son adresse (N-1) : un étudiant sur une page de la scolarité,
 * par exemple. Rendue dans l'espace de la personne, à la place de la page : rien n'est chargé et
 * aucune action n'est proposée ; le bouton ramène à son accueil.
 */
export function PageAccessDenied() {
  return (
    <StateBlock
      title="Vous n'avez pas accès à cette page"
      actions={
        <a className="btn btn-primary" href={HOME_HREF}>
          Revenir à mon espace
        </a>
      }
    >
      <p>Cette page appartient à un autre espace de la gestion des PFE. {SPACE_RULE}</p>
      <p>{ACCESS_HELP}</p>
    </StateBlock>
  );
}
