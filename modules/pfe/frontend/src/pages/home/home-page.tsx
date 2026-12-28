'use client';

import { useCallback } from 'react';
import { Alert, PageHeader } from '../../ui';
import {
  getDashboard,
  getDashboardCounters,
  type Dashboard,
  type DashboardCounters,
} from '../../api';
import { LoadErrorAlert } from '../../components/error-alert';
import { plural } from '../../format';
import { PATHS } from '../../paths';
import { optional } from '../../settle';
import { useApiData } from '../../use-api-data';
import { AdministrationHome } from './administration-home';
import { QuickLinks } from './quick-links';
import { COMMON_LINKS, ROLE_LINKS } from './role-links';
import { StudentHome } from './student-home';
import { TeacherHome } from './teacher-home';

/**
 * Accueil du module : la coque ne donne pas le rôle de l'utilisateur, le tableau de bord le donne
 * (`kind` : rôle le plus élevé). Liens et chiffres suivent ce rôle. Les compteurs sont facultatifs :
 * s'ils manquent, le tableau de bord s'affiche sans les nombres des liens ni les avis non lus.
 */
export function HomePage() {
  const load = useCallback(
    () => Promise.all([getDashboard(), optional(getDashboardCounters())]),
    [],
  );
  const { state } = useApiData(load);

  return (
    <>
      <PageHeader
        title="Projets de fin d'études"
        description="Sujets, candidatures, dossiers et soutenances de la campagne en cours."
      />
      {state.status === 'loading' && <p>Chargement du tableau de bord…</p>}
      {state.status === 'error' && (
        <LoadErrorAlert error={state.error} title="Tableau de bord indisponible" />
      )}
      {state.status === 'ready' && (
        <RoleDashboard dashboard={state.data[0]} counters={state.data[1] ?? {}} />
      )}
    </>
  );
}

function RoleDashboard({
  dashboard,
  counters,
}: {
  dashboard: Dashboard;
  counters: DashboardCounters;
}) {
  const unread = counters.notifications ?? 0;
  return (
    <>
      {unread > 0 && (
        <Alert tone="info" title={plural(unread, 'avis non lu', 'avis non lus')}>
          <a href={PATHS.notifications}>Voir les avis</a>
        </Alert>
      )}
      <QuickLinks links={[...ROLE_LINKS[dashboard.kind], ...COMMON_LINKS]} counters={counters} />
      {dashboard.kind === 'student' && <StudentHome dashboard={dashboard} />}
      {dashboard.kind === 'teacher' && <TeacherHome dashboard={dashboard} />}
      {dashboard.kind === 'administration' && <AdministrationHome dashboard={dashboard} />}
    </>
  );
}
