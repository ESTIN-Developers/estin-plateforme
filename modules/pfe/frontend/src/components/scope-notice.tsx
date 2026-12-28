import type { ReactNode } from 'react';
import { Alert } from '../ui';
import type { Campaign } from '../api';
import { plural } from '../format';
import { PATHS } from '../paths';

/**
 * Règle R46, dite sans rien supposer de l'étudiant : vraie pour un étudiant de dernière année qui
 * n'a pas encore candidaté comme pour un étudiant d'une autre année, qui ne le pourra pas. Seule la
 * fiche d'un sujet (éligibilité) dit à l'étudiant s'il peut candidater.
 */
export const SCOPE_TEXT =
  'Les candidatures sont réservées aux étudiants de dernière année (3CS) inscrits cette année universitaire : la fiche de chaque sujet indique si vous pouvez candidater.';

/**
 * Étudiant sans candidature ni affectation (aucune donnée PFE) : un avis neutre, la règle et le
 * catalogue, plutôt qu'un tableau vide.
 */
export function ScopeNotice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <Alert tone="info" title={title}>
      {children}
      <p>{SCOPE_TEXT}</p>
      <a href={PATHS.studentSubjects}>Parcourir les sujets</a>
    </Alert>
  );
}

/**
 * « Vous pouvez avoir 3 candidatures en attente au maximum. » (réglage de la campagne) : seulement
 * pour un étudiant qui peut candidater (N-4).
 */
export function MaximumApplications({ campaign }: { campaign: Campaign }) {
  return (
    <>
      Vous pouvez avoir{' '}
      {plural(
        campaign.maxApplicationsPerStudent,
        'candidature en attente',
        'candidatures en attente',
      )}{' '}
      au maximum.
    </>
  );
}
