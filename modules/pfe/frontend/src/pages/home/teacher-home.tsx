import { DataTable, Ref } from '../../ui';
import type { Defense, TeacherDashboard } from '../../api';
import {
  EMPTY,
  JURY_ROLE_LABELS,
  formatDateTime,
  formatNumber,
  labelOf,
  nameLabel,
} from '../../format';
import { PATHS } from '../../paths';

const TO_DO_LABELS: Record<string, string> = {
  pendingApplications: 'Candidatures en attente',
  subjectsToRevise: 'Sujets à modifier',
  authorizationsToUpload: 'Autorisations de soutenance à déposer',
  reportsToFile: 'Rapports de soutenance à déposer',
};

/**
 * Page de chaque tâche. `reportsToFile` compte toutes les campagnes : « Mes jurys » liste la
 * campagne en cours et ouvre par sa cote une soutenance d'une campagne précédente (R37/R38).
 */
const TO_DO_LINKS: Record<string, string> = {
  pendingApplications: PATHS.teacherApplications({ status: 'pending' }),
  subjectsToRevise: PATHS.teacherSubjects,
  authorizationsToUpload: PATHS.teacherSupervised,
  reportsToFile: PATHS.teacherJuries,
};

interface CountRow {
  key: string;
  label: string;
  count: number;
}

/**
 * Tableau de bord de l'enseignant et du chef de département : tâches (chacune mène à sa page) et
 * prochaines soutenances de la campagne en cours.
 */
export function TeacherHome({ dashboard }: { dashboard: TeacherDashboard }) {
  const toDo: CountRow[] = Object.entries(dashboard.toDo ?? {}).map(([key, count]) => ({
    key,
    label: labelOf(TO_DO_LABELS, key),
    count,
  }));

  return (
    <>
      <DataTable<CountRow>
        rowHeaders
        caption="À faire"
        columns={[
          {
            key: 'label',
            header: 'Tâche',
            render: (row) => {
              const href = TO_DO_LINKS[row.key];
              return href ? <a href={href}>{row.label}</a> : row.label;
            },
          },
          {
            key: 'count',
            header: 'Nombre',
            align: 'right',
            render: (row) => formatNumber(row.count),
          },
        ]}
        rows={toDo}
        getRowKey={(row) => row.key}
        emptyMessage="Rien à faire pour l'instant."
      />
      <DataTable<Defense>
        caption="Prochaines soutenances"
        columns={[
          {
            key: 'start',
            header: 'Date',
            nowrap: true,
            render: (row) => formatDateTime(row.start),
          },
          {
            key: 'ref',
            header: 'Soutenance',
            nowrap: true,
            render: (row) => (
              <a href={PATHS.teacherDefense(row.ref)}>
                <Ref>{row.ref}</Ref>
              </a>
            ),
          },
          { key: 'student', header: 'Étudiant', render: (row) => nameLabel(row.student) },
          {
            key: 'subject',
            header: 'Sujet',
            nowrap: true,
            render: (row) => row.subject?.ref ?? EMPTY,
          },
          { key: 'room', header: 'Salle', render: (row) => row.room.label ?? row.room.id },
          {
            key: 'myRole',
            header: 'Mon rôle',
            render: (row) => (row.myRole ? JURY_ROLE_LABELS[row.myRole] : EMPTY),
          },
        ]}
        rows={dashboard.upcomingDefenses ?? []}
        getRowKey={(row) => row.ref}
        emptyMessage="Aucune soutenance programmée."
      />
    </>
  );
}
