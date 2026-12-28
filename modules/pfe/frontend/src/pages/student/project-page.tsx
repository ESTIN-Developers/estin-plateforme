'use client';

import { useCallback, useRef, useState, type FormEvent } from 'react';
import { Alert, Button, DataTable, PageHeader, TextField, keepRefs } from '../../ui';
import {
  getCurrentCampaign,
  getMyProject,
  uploadProjectDocument,
  type Campaign,
  type DocumentType,
  type JuryMember,
  type Project,
  type ProjectDocument,
} from '../../api';
import { DocumentsTable } from '../../components/documents-table';
import { FormErrorAlert, LoadErrorAlert } from '../../components/error-alert';
import { SCOPE_TEXT } from '../../components/scope-notice';
import { NO_FORM_ERRORS, formErrors, type FormErrors } from '../../errors';
import {
  DOCUMENT_TYPE_LABELS,
  EMPTY,
  JURY_DECISION_LABELS,
  JURY_ROLE_LABELS,
  formatDate,
  formatDateTime,
  formatNumber,
  formatTime,
  teacherLabel,
} from '../../format';
import { PATHS } from '../../paths';
import { optional } from '../../settle';
import { useErrorFocus, useFocusWhen } from '../../submit-focus';
import { useApiData } from '../../use-api-data';

/** Pièces que l'étudiant dépose, dans l'ordre du dossier. */
const STUDENT_DOCUMENTS = ['thesis', 'plagiarism-report'] as const;
type StudentDocumentType = (typeof STUDENT_DOCUMENTS)[number];

const REQUIRED_DOCUMENTS: DocumentType[] = ['authorization', 'thesis', 'plagiarism-report'];

const UPLOAD_TEXTS: Record<
  StudentDocumentType,
  { label: string; upload: string; replace: string; done: string }
> = {
  thesis: {
    label: 'Mémoire final (PDF)',
    upload: 'Déposer le mémoire',
    replace: 'Remplacer le mémoire',
    done: 'Le mémoire final est enregistré',
  },
  'plagiarism-report': {
    label: 'Rapport de plagiat (PDF)',
    upload: 'Déposer le rapport de plagiat',
    replace: 'Remplacer le rapport de plagiat',
    done: 'Le rapport de plagiat est enregistré',
  },
};

/**
 * Dossier du PFE de l'étudiant (`etudiant/pfe`) : pièces, soutenance et dépôt du mémoire et du
 * rapport de plagiat. La campagne (tailles maximales, remplacement des pièces) est facultative :
 * sans campagne ouverte, l'API refuse de toute façon les dépôts.
 */
export function StudentProjectPage() {
  const load = useCallback(() => Promise.all([getMyProject(), optional(getCurrentCampaign())]), []);
  const { state, reload } = useApiData(load);
  // Message du dernier dépôt réussi, effacé dès qu'un nouveau dépôt commence.
  const [uploaded, setUploaded] = useState<string | null>(null);
  // Dépôt réussi : focus sur sa confirmation, en tête de page (N-2).
  const uploadedRef = useRef<HTMLDivElement>(null);
  useFocusWhen(uploaded, uploadedRef);

  const project = state.status === 'ready' ? state.data[0].project : null;

  return (
    <>
      <PageHeader
        title="Mon PFE"
        description={
          project
            ? [project.subject.ref, project.subject.title].filter(Boolean).join(' · ')
            : undefined
        }
      />
      {state.status === 'loading' && <p>Chargement du dossier…</p>}
      {state.status === 'error' && (
        <LoadErrorAlert error={state.error} title="Dossier indisponible" />
      )}
      {state.status === 'ready' && !project && (
        <Alert tone="info" title="Vous n'êtes affecté à aucun sujet">
          <p>
            Votre dossier s&apos;ouvre dès qu&apos;un encadrant accepte votre candidature. Vous y
            déposerez votre mémoire final et le rapport de plagiat.
          </p>
          <p>{SCOPE_TEXT}</p>
          <a href={PATHS.studentSubjects}>Parcourir les sujets</a>
        </Alert>
      )}
      {state.status === 'ready' && project && (
        <>
          {uploaded && (
            <Alert tone="success" ref={uploadedRef}>
              {uploaded}
            </Alert>
          )}
          <ProjectSummaryTable project={project} />
          <ProjectStatus project={project} />
          <DocumentsTable documents={project.documents ?? []} />
          <UploadSection
            project={project}
            campaign={state.data[1]}
            onUploadStart={() => setUploaded(null)}
            onUploaded={(text) => {
              setUploaded(text);
              reload();
            }}
          />
        </>
      )}
    </>
  );
}

const hasDocument = (project: Project, type: DocumentType) =>
  (project.documents ?? []).some((item) => item.type === type);

const missingDocuments = (project: Project): DocumentType[] =>
  project.missingDocuments ?? REQUIRED_DOCUMENTS.filter((type) => !hasDocument(project, type));

interface SummaryRow {
  label: string;
  value: string;
}

function ProjectSummaryTable({ project }: { project: Project }) {
  const missing = missingDocuments(project);
  const rows: SummaryRow[] = [
    { label: 'Sujet', value: `${project.subject.ref} · ${project.subject.title ?? EMPTY}` },
    { label: 'Encadrant', value: teacherLabel(project.supervisor ?? project.subject.supervisor) },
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
      caption="Mon dossier"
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

/** Où en est le dossier, et ce qu'il reste à faire. */
function ProjectStatus({ project }: { project: Project }) {
  const defense = project.defense;
  if (defense?.status === 'archived') {
    return (
      <Alert tone="info" title="Dossier archivé">
        Le rapport du jury est déposé et votre dossier est archivé. Les pièces restent consultables
        mais ne peuvent plus être remplacées.
      </Alert>
    );
  }
  if (defense?.status === 'report-filed') {
    const decision = defense.decision ? JURY_DECISION_LABELS[defense.decision] : null;
    return (
      <Alert tone="success" title="Rapport de soutenance déposé">
        {decision &&
          (defense.grade !== null && defense.grade !== undefined
            ? `Décision du jury\u00a0: ${decision}, ${String(defense.grade).replace('.', ',')} sur 20. `
            : `Décision du jury\u00a0: ${decision}. `)}
        La scolarité archivera votre dossier.
      </Alert>
    );
  }
  if (defense) {
    return (
      <>
        <Alert
          tone="info"
          title={`Soutenance programmée le ${formatDate(defense.start)} de ${formatTime(defense.start)} à ${formatTime(defense.end)}`}
        >
          <p>Salle&nbsp;: {keepRefs(defense.room.label ?? defense.room.id)}.</p>
          {defense.remarks && <p>Observations&nbsp;: {keepRefs(defense.remarks)}</p>}
          <p>Une modification vous sera signalée par un avis.</p>
        </Alert>
        <DataTable<JuryMember>
          caption="Jury de soutenance"
          rowHeaders
          columns={[
            { key: 'role', header: 'Rôle', render: (row) => JURY_ROLE_LABELS[row.role] },
            { key: 'name', header: 'Enseignant', render: (row) => teacherLabel(row) },
          ]}
          rows={defense.jury}
          getRowKey={(row) => `${row.role}-${row.id}`}
        />
      </>
    );
  }
  if (project.complete) {
    return (
      <Alert tone="success" title="Votre dossier est complet">
        La scolarité peut maintenant programmer votre soutenance&#x202f;; vous recevrez un avis avec
        la date, la salle et la composition du jury.
      </Alert>
    );
  }
  if (!hasDocument(project, 'authorization')) {
    return (
      <Alert tone="info" title="En attente de l'autorisation de soutenance">
        Vous pourrez déposer votre mémoire final et le rapport de plagiat quand votre encadrant aura
        déposé l&apos;autorisation de soutenance. Vous en serez prévenu par un avis.
      </Alert>
    );
  }
  const missing = missingDocuments(project).map((type) => DOCUMENT_TYPE_LABELS[type]);
  return (
    <Alert tone="info" title="Pièces à déposer">
      La soutenance pourra être programmée quand vous aurez déposé&nbsp;: {missing.join(', ')}.
    </Alert>
  );
}

function UploadSection({
  project,
  campaign,
  onUploadStart,
  onUploaded,
}: {
  project: Project;
  campaign: Campaign | null;
  onUploadStart: () => void;
  onUploaded: (message: string) => void;
}) {
  // Dépôts fermés : soutenance programmée (ou dossier archivé), ou autorisation pas encore déposée.
  if (project.defense || !hasDocument(project, 'authorization')) return null;
  const replacementAllowed = campaign?.documentReplacementAllowed ?? true;
  const types = STUDENT_DOCUMENTS.filter(
    (type) => replacementAllowed || !hasDocument(project, type),
  );
  if (types.length === 0) return null;
  // Action principale : la première pièce manquante ; les remplacements restent secondaires.
  const primary = types.find((type) => !hasDocument(project, type));

  return (
    <section>
      <h2>Déposer une pièce</h2>
      {types.map((type) => (
        <UploadForm
          key={type}
          projectId={project.id}
          type={type}
          current={(project.documents ?? []).find((item) => item.type === type)}
          maxSizeMb={type === 'thesis' ? campaign?.maxThesisSizeMb : campaign?.maxDocumentSizeMb}
          primary={type === primary}
          onStart={onUploadStart}
          onUploaded={onUploaded}
        />
      ))}
    </section>
  );
}

function UploadForm({
  projectId,
  type,
  current,
  maxSizeMb,
  primary,
  onStart,
  onUploaded,
}: {
  projectId: number;
  type: StudentDocumentType;
  /** Version en vigueur de la pièce, si elle est déjà déposée. */
  current: ProjectDocument | undefined;
  maxSizeMb: number | undefined;
  primary: boolean;
  /** Nouvelle tentative de dépôt : la page efface le message du dépôt précédent. */
  onStart: () => void;
  onUploaded: (message: string) => void;
}) {
  const texts = UPLOAD_TEXTS[type];
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FormErrors>(NO_FORM_ERRORS);
  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  // Dépôt refusé : focus sur le champ du fichier, sinon sur le message de l'API (N-2).
  useErrorFocus(errors, formRef, errorRef);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onStart();
    const form = event.currentTarget;
    const input = form.elements.namedItem('file') as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) {
      setErrors({ ...NO_FORM_ERRORS, fields: { file: 'Choisissez le fichier PDF à déposer.' } });
      return;
    }
    setPending(true);
    setErrors(NO_FORM_ERRORS);
    try {
      const uploaded = await uploadProjectDocument(projectId, { type, file });
      form.reset();
      onUploaded(
        `${texts.done} (version ${formatNumber(uploaded.version)}). Votre encadrant est prévenu.`,
      );
    } catch (error) {
      setErrors(formErrors(error, ['file']));
    } finally {
      setPending(false);
    }
  };

  const size = maxSizeMb ? `PDF, ${formatNumber(maxSizeMb)} Mo au maximum.` : 'PDF.';
  const hint = current
    ? `${size} Il remplacera la version ${formatNumber(current.version)} déposée le ${formatDate(current.uploadedAt)}.`
    : size;

  return (
    <form
      ref={formRef}
      aria-label={current ? texts.replace : texts.upload}
      noValidate
      onSubmit={submit}
    >
      <FormErrorAlert ref={errorRef} errors={errors} title="Le dépôt n'a pas abouti" />
      <TextField
        label={texts.label}
        name="file"
        type="file"
        accept="application/pdf,.pdf"
        hint={hint}
        error={errors.fields.file}
      />
      <Button type="submit" variant={primary ? 'primary' : 'secondary'} loading={pending}>
        {current ? texts.replace : texts.upload}
      </Button>
    </form>
  );
}
