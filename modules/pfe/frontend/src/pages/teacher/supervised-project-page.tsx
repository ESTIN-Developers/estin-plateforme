'use client';

import { useCallback, useRef, useState, type FormEvent } from 'react';
import { Alert, Button, DataTable, PageHeader, TextField, type ModulePageProps } from '../../ui';
import {
  getCurrentCampaign,
  getProject,
  uploadProjectDocument,
  type Campaign,
  type Project,
} from '../../api';
import { DocumentsTable } from '../../components/documents-table';
import { FormErrorAlert, LoadErrorAlert } from '../../components/error-alert';
import { NO_FORM_ERRORS, formErrors, type FormErrors } from '../../errors';
import {
  DOCUMENT_TYPE_LABELS,
  EMPTY,
  formatDate,
  formatDateTime,
  formatNumber,
  nameLabel,
  personName,
} from '../../format';
import { PATHS } from '../../paths';
import { optional } from '../../settle';
import { useErrorFocus, useFocusWhen } from '../../submit-focus';
import { useApiData } from '../../use-api-data';
import { DefenseNotice } from './defense-notice';
import { hasDocument, missingDocuments } from '../../project-labels';

/** Identifiant de dossier : entier positif (`ProjectId` du contrat). */
const PROJECT_ID = /^[1-9]\d{0,9}$/;

/**
 * Dossier d'un étudiant encadré (`enseignant/encadres/:id`) : état, pièces, soutenance, et dépôt de
 * l'autorisation de soutenance avec l'attestation de l'encadrant. La campagne (taille maximale,
 * remplacement des pièces) est facultative : sans elle, l'API tranche au dépôt.
 */
export function TeacherSupervisedProjectPage({ params }: ModulePageProps) {
  const rawId = params.id ?? '';
  const projectId = PROJECT_ID.test(rawId) ? Number(rawId) : null;
  const load = useCallback(
    () =>
      projectId === null
        ? Promise.reject(new Error('Identifiant de dossier invalide.'))
        : Promise.all([getProject(projectId), optional(getCurrentCampaign())]),
    [projectId],
  );
  const { state, reload } = useApiData(load);
  // Message du dernier dépôt réussi, effacé dès qu'un nouveau dépôt commence.
  const [uploaded, setUploaded] = useState<string | null>(null);
  // Dépôt réussi : focus sur sa confirmation, en tête de page (N-2).
  const uploadedRef = useRef<HTMLDivElement>(null);
  useFocusWhen(uploaded, uploadedRef);

  const project = state.status === 'ready' ? state.data[0] : null;
  const name = project ? personName(project.student) : null;

  return (
    <>
      <PageHeader
        title={name ? `Dossier de ${name}` : 'Dossier encadré'}
        description={
          project
            ? [project.subject.ref, project.subject.title].filter(Boolean).join(' · ')
            : undefined
        }
      />
      {projectId === null && (
        <Alert tone="error" title="Dossier indisponible">
          Ce dossier n&apos;existe pas. Ouvrez-le depuis la liste des étudiants encadrés.
        </Alert>
      )}
      {projectId !== null && state.status === 'loading' && <p>Chargement du dossier…</p>}
      {projectId !== null && state.status === 'error' && (
        <LoadErrorAlert error={state.error} title="Dossier indisponible" />
      )}
      {project && state.status === 'ready' && (
        <>
          {uploaded && (
            <Alert tone="success" ref={uploadedRef}>
              {uploaded}
            </Alert>
          )}
          <ProjectSummaryTable project={project} />
          <ProjectStatus project={project} />
          <DocumentsTable documents={project.documents ?? []} uploaderLabel={nameLabel} />
          <AuthorizationSection
            project={project}
            campaign={state.data[1]}
            onStart={() => setUploaded(null)}
            onUploaded={(message) => {
              setUploaded(message);
              reload();
            }}
          />
        </>
      )}
      <p>
        <a href={PATHS.teacherSupervised}>Revenir aux étudiants encadrés</a>
      </p>
    </>
  );
}

interface SummaryRow {
  label: string;
  value: string;
}

function ProjectSummaryTable({ project }: { project: Project }) {
  const missing = missingDocuments(project);
  const rows: SummaryRow[] = [
    { label: 'Étudiant', value: nameLabel(project.student) },
    { label: 'Identifiant', value: project.student.id },
    { label: 'Sujet', value: `${project.subject.ref} · ${project.subject.title ?? EMPTY}` },
    {
      label: 'État du dossier',
      value:
        project.complete || missing.length === 0
          ? 'Complet'
          : `Pièces manquantes\u00a0: ${missing.map((type) => DOCUMENT_TYPE_LABELS[type]).join(', ')}`,
    },
    {
      label: 'Soutenance',
      // Comme la liste des étudiants encadrés : « À programmer » seulement pour un dossier complet.
      value: project.defense
        ? formatDateTime(project.defense.start)
        : project.complete || missing.length === 0
          ? 'À programmer'
          : 'Pas encore possible',
    },
  ];
  return (
    <DataTable<SummaryRow>
      caption="Dossier encadré"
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

/** Où en est le dossier, et ce qu'il reste à faire (à l'étudiant ou à l'encadrant). */
function ProjectStatus({ project }: { project: Project }) {
  if (project.defense) return <DefenseNotice defense={project.defense} />;
  if (project.complete) {
    return (
      <Alert tone="success" title="Le dossier est complet">
        La scolarité peut programmer la soutenance.
      </Alert>
    );
  }
  if (!hasDocument(project, 'authorization')) {
    return (
      <Alert tone="info" title="Autorisation de soutenance attendue">
        L&apos;étudiant pourra déposer son mémoire final et le rapport de plagiat après votre
        autorisation.
      </Alert>
    );
  }
  const missing = missingDocuments(project).map((type) => DOCUMENT_TYPE_LABELS[type].toLowerCase());
  return (
    <Alert tone="info" title="Pièces de l'étudiant attendues">
      L&apos;étudiant doit encore déposer&nbsp;: {missing.join(', ')}.
    </Alert>
  );
}

function AuthorizationSection({
  project,
  campaign,
  onStart,
  onUploaded,
}: {
  project: Project;
  campaign: Campaign | null;
  onStart: () => void;
  onUploaded: (message: string) => void;
}) {
  // Dépôt fermé : soutenance programmée (ou dossier archivé), ou remplacement interdit.
  if (project.defense) return null;
  const current = (project.documents ?? []).find((item) => item.type === 'authorization');
  if (current && campaign && !campaign.documentReplacementAllowed) {
    return (
      <Alert tone="info" title="Autorisation de soutenance déposée">
        La campagne n&apos;autorise pas le remplacement des pièces.
      </Alert>
    );
  }
  return (
    <section>
      <h2>{current ? "Remplacer l'autorisation de soutenance" : 'Autorisation de soutenance'}</h2>
      <AuthorizationForm
        project={project}
        replaces={current ? { version: current.version, uploadedAt: current.uploadedAt } : null}
        maxSizeMb={campaign?.maxDocumentSizeMb}
        onStart={onStart}
        onUploaded={onUploaded}
      />
    </section>
  );
}

function AuthorizationForm({
  project,
  replaces,
  maxSizeMb,
  onStart,
  onUploaded,
}: {
  project: Project;
  /** Version en vigueur, si l'autorisation est déjà déposée. */
  replaces: { version: number; uploadedAt: string } | null;
  maxSizeMb: number | undefined;
  onStart: () => void;
  onUploaded: (message: string) => void;
}) {
  const [attested, setAttested] = useState(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FormErrors>(NO_FORM_ERRORS);
  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  // Dépôt refusé : focus sur le champ en erreur, sinon sur le message de l'API (N-2).
  useErrorFocus(errors, formRef, errorRef);
  const name = personName(project.student);
  const label = replaces ? "Remplacer l'autorisation" : "Déposer l'autorisation";

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onStart();
    const form = event.currentTarget;
    const file = (form.elements.namedItem('file') as HTMLInputElement | null)?.files?.[0];
    const missing: Record<string, string> = {};
    if (!file) missing.file = 'Choisissez le fichier PDF à déposer.';
    if (!attested) missing.attestation = "Cochez l'attestation pour déposer l'autorisation.";
    if (!file || !attested) {
      setErrors({ ...NO_FORM_ERRORS, fields: missing });
      return;
    }
    setPending(true);
    setErrors(NO_FORM_ERRORS);
    try {
      const uploaded = await uploadProjectDocument(project.id, {
        type: 'authorization',
        file,
        attestation: true,
      });
      form.reset();
      setAttested(false);
      onUploaded(
        `L'autorisation de soutenance de ${name ?? project.student.id} est enregistrée (version ${formatNumber(uploaded.version)}). L'étudiant est prévenu\u00a0: il peut déposer son mémoire final et son rapport de plagiat.`,
      );
    } catch (error) {
      setErrors(formErrors(error, ['file', 'attestation']));
    } finally {
      setPending(false);
    }
  };

  const size = maxSizeMb ? `PDF, ${formatNumber(maxSizeMb)} Mo au maximum.` : 'PDF.';
  const hint = replaces
    ? `Le formulaire de l'école, signé et scanné. ${size} Il remplacera la version ${formatNumber(replaces.version)} déposée le ${formatDate(replaces.uploadedAt)}.`
    : `Le formulaire de l'école, signé et scanné. ${size}`;

  return (
    <form ref={formRef} aria-label={label} noValidate onSubmit={submit}>
      <FormErrorAlert ref={errorRef} errors={errors} title="Le dépôt n'a pas abouti" />
      <TextField
        label="Autorisation signée (PDF)"
        name="file"
        type="file"
        accept="application/pdf,.pdf"
        hint={hint}
        error={errors.fields.file}
      />
      <TextField
        label={`J'atteste que le travail de ${name ?? "l'étudiant"} est suffisamment avancé pour être soutenu`}
        name="attestation"
        type="checkbox"
        required
        checked={attested}
        onChange={(event) => setAttested(event.target.checked)}
        error={errors.fields.attestation}
      />
      <Button type="submit" variant={replaces ? 'secondary' : 'primary'} loading={pending}>
        {label}
      </Button>
    </form>
  );
}
