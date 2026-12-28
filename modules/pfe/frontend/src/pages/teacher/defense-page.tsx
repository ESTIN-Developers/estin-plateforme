'use client';

import { useCallback, useRef, useState } from 'react';
import { Alert, DataTable, PageHeader, type ModulePageProps } from '../../ui';
import { getDefense, getProject, type Defense, type Project } from '../../api';
import { JuryTable, decisionLabel, defenseWhen } from '../../components/defense-details';
import { DefenseReportForm } from '../../components/defense-report-form';
import { DocumentsTable } from '../../components/documents-table';
import { LoadErrorAlert } from '../../components/error-alert';
import {
  DEFENSE_STATUS_LABELS,
  EMPTY,
  JURY_ROLE_LABELS,
  nameLabel,
  personName,
} from '../../format';
import { PATHS } from '../../paths';
import { settle, type Settled } from '../../settle';
import { useFocusWhen } from '../../submit-focus';
import { useApiData } from '../../use-api-data';

/**
 * Soutenance où l'enseignant siège (`enseignant/jurys/:ref`) : date, salle, jury, pièces du dossier
 * et, pour le président, dépôt du rapport (décision, note, PDF), y compris pour une soutenance d'une
 * campagne précédente (R37/R38). Les pièces sont facultatives : sans elles, la soutenance et le dépôt
 * restent affichés.
 */
export function TeacherDefensePage({ params }: ModulePageProps) {
  const ref = params.ref ?? '';
  const load = useCallback(
    () =>
      getDefense(ref).then(
        async (defense) =>
          [
            defense,
            await settle(getProject(defense.projectId)),
            // Soutenance commencée : lu au chargement (jamais pendant le rendu).
            Date.parse(defense.start) <= Date.now(),
          ] as const,
      ),
    [ref],
  );
  const { state, reload } = useApiData(load);
  // Message du dernier dépôt réussi, effacé dès qu'un nouveau dépôt commence.
  const [filed, setFiled] = useState<string | null>(null);
  // Dépôt réussi : focus sur sa confirmation, en tête de page (N-2).
  const filedRef = useRef<HTMLDivElement>(null);
  useFocusWhen(filed, filedRef);

  const defense = state.status === 'ready' ? state.data[0] : null;
  const name = defense ? personName(defense.student) : null;

  return (
    <>
      <PageHeader
        title={name ? `Soutenance de ${name}` : `Soutenance ${ref}`}
        description={
          defense?.subject
            ? [defense.subject.ref, defense.subject.title].filter(Boolean).join(' · ')
            : undefined
        }
      />
      {state.status === 'loading' && <p>Chargement de la soutenance…</p>}
      {state.status === 'error' && (
        <LoadErrorAlert error={state.error} title="Soutenance indisponible" />
      )}
      {defense && state.status === 'ready' && (
        <>
          {filed && (
            <Alert tone="success" ref={filedRef}>
              {filed}
            </Alert>
          )}
          <DefenseSummary defense={defense} />
          <JuryTable jury={defense.jury} />
          <ProjectDocuments project={state.data[1]} />
          <ReportSection
            defense={defense}
            started={state.data[2]}
            onStart={() => setFiled(null)}
            onFiled={(message) => {
              setFiled(message);
              reload();
            }}
          />
        </>
      )}
      <p>
        <a href={PATHS.teacherJuries}>Revenir à mes jurys</a>
      </p>
    </>
  );
}

interface SummaryRow {
  label: string;
  value: string;
}

function DefenseSummary({ defense }: { defense: Defense }) {
  const decision = decisionLabel(defense);
  const rows: SummaryRow[] = [
    { label: 'Date', value: defenseWhen(defense) },
    { label: 'Salle', value: defense.room.label ?? defense.room.id },
    { label: 'Étudiant', value: nameLabel(defense.student) },
    {
      label: 'Sujet',
      value: defense.subject ? `${defense.subject.ref} · ${defense.subject.title ?? EMPTY}` : EMPTY,
    },
    { label: 'Mon rôle', value: defense.myRole ? JURY_ROLE_LABELS[defense.myRole] : EMPTY },
    { label: 'État', value: DEFENSE_STATUS_LABELS[defense.status] },
    ...(decision ? [{ label: 'Décision', value: decision }] : []),
    ...(defense.remarks ? [{ label: 'Observations', value: defense.remarks }] : []),
  ];
  return (
    <DataTable<SummaryRow>
      caption="Soutenance"
      rowHeaders
      columns={[
        { key: 'label', header: 'Rubrique' },
        { key: 'value', header: 'Détail' },
      ]}
      rows={rows}
      getRowKey={(row) => row.label}
    />
  );
}

function ProjectDocuments({ project }: { project: Settled<Project> }) {
  if (!project.ok) return <LoadErrorAlert error={project.error} title="Pièces indisponibles" />;
  return <DocumentsTable documents={project.value.documents ?? []} uploaderLabel={nameLabel} />;
}

function ReportSection({
  defense,
  started,
  onStart,
  onFiled,
}: {
  defense: Defense;
  started: boolean;
  onStart: () => void;
  onFiled: (message: string) => void;
}) {
  if (defense.status === 'archived') {
    return (
      <Alert tone="info" title="Le dossier est archivé">
        Le rapport de soutenance ne peut plus être déposé ni remplacé.
      </Alert>
    );
  }
  if (defense.myRole !== 'president') {
    const president = defense.jury.find((member) => member.role === 'president');
    const presidentName = president ? personName(president) : null;
    return (
      <Alert tone="info" title="Rapport de soutenance">
        {defense.status === 'report-filed'
          ? 'Le rapport est déposé.'
          : presidentName
            ? `Le rapport est déposé par le président du jury, ${presidentName}.`
            : 'Le rapport est déposé par le président du jury.'}
      </Alert>
    );
  }
  return (
    <section>
      <h2>Rapport de soutenance</h2>
      <DefenseReportForm
        defense={defense}
        started={started}
        onStart={onStart}
        onFiled={() => {
          const student = personName(defense.student);
          onFiled(
            `Le rapport de soutenance est enregistré. ${student ? `${student}, son` : "L'étudiant, son"} encadrant et la scolarité peuvent le consulter\u202f; la scolarité archivera ensuite le dossier.`,
          );
        }}
      />
    </section>
  );
}
