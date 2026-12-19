'use client';

import { useCallback } from 'react';
import { Alert, PageHeader } from '../../ui';
import { getCurrentCampaign, listCatalogDomains, listMySubjects } from '../../api';
import { formatDate, formatNumber } from '../../format';
import { PATHS } from '../../paths';
import { optional } from '../../settle';
import { useApiData } from '../../use-api-data';
import { SubjectForm } from './subject-form';
import { countedSubjects, proposalsClosed } from '../../subject-labels';

const INTRODUCTION =
  'Tous les champs sont obligatoires pour la soumission, sauf les conditions particulières. Un brouillon peut rester incomplet.';

/**
 * Proposition d'un sujet (`enseignant/sujets/nouveau`). Le formulaire s'affiche aussitôt : la
 * campagne (nombre maximal d'étudiants, quota), les sujets déjà proposés et les domaines du
 * catalogue ne servent qu'aux aides de saisie, et leur échec ne bloque rien (l'API vérifie tout).
 * Seule exception : la campagne dit les propositions closes (comme « Mes sujets ») ; l'avis
 * remplace alors le formulaire, puisqu'un sujet ne pourrait plus être soumis.
 */
export function TeacherNewSubjectPage() {
  const load = useCallback(
    () =>
      Promise.all([
        optional(getCurrentCampaign()),
        optional(listMySubjects()),
        optional(listCatalogDomains()),
      ]),
    [],
  );
  const { state } = useApiData(load);
  const [campaign, mine, domains] = state.status === 'ready' ? state.data : [null, null, null];

  const rank =
    campaign && mine
      ? `Sujet ${formatNumber(countedSubjects(mine.data) + 1)} sur ${formatNumber(campaign.maxSubjectsPerTeacher)}. `
      : '';

  if (campaign && proposalsClosed(campaign)) {
    return (
      <>
        <PageHeader title="Proposer un sujet" />
        <Alert tone="warning" title="Les propositions de sujets sont closes">
          <p>
            Elles sont closes depuis le {formatDate(campaign.proposalsDeadline)}&nbsp;: aucun
            nouveau sujet ne peut être soumis pour cette campagne.
          </p>
          <a href={PATHS.teacherSubjects}>Revenir à mes sujets</a>
        </Alert>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Proposer un sujet" description={`${rank}${INTRODUCTION}`} />
      <SubjectForm
        campaign={campaign}
        domains={domains?.data ?? []}
        submitLabel="Soumettre à la scolarité"
        saveLabel="Enregistrer le brouillon"
      />
    </>
  );
}
