'use client';

import { useId } from 'react';
import { Alert, Button } from '@estin/shell-ui';
import { formatDate } from '../lib/format';
import { apiPath, pagePath } from '../lib/paths';
import { isAdmin, type Session } from '../lib/session';
import { useNames } from '../lib/use-names';
import { LinkButton } from '../ui/link-button';
import { PdfUpload } from '../ui/pdf-upload';
import { PdfVersions } from '../ui/pdf-versions';
import styles from '../ui/ui.module.css';
import { useNotice } from '../ui/use-notice';
import { FileStatus } from './file-status';
import { DOCUMENTS, DOCUMENT_TYPES, fileStatusText } from './labels';
import type { DocumentType, PfeFile } from './types';

/** Programmer la soutenance d'un dossier complet ; sinon dire ce qui l'empêche. */
function ScheduleAction({ file }: { file: PfeFile }) {
  const reasonId = useId();
  if (file.status === 'complete') {
    return (
      <p>
        <LinkButton to={`/soutenances/programmer/${file.id}`}>Programmer la soutenance</LinkButton>
      </p>
    );
  }
  return (
    <div className={styles.section}>
      <Button disabled aria-describedby={reasonId}>
        Programmer la soutenance
      </Button>
      <p id={reasonId} className={styles.muted}>
        {fileStatusText(file)}.
      </p>
    </div>
  );
}

function DocumentSection({
  session,
  file,
  type,
  primary,
  onUploaded,
}: {
  session: Session;
  file: PfeFile;
  type: DocumentType;
  /** Première pièce que la personne doit encore déposer. */
  primary: boolean;
  onUploaded: () => void;
}) {
  const headingId = useId();
  const { title, upload, from } = DOCUMENTS[type];
  const latest = file.documents.find((document) => document.type === type);
  const uploader = from === 'supervisor' ? file.supervisorId : file.studentId;
  const base = apiPath(`/files/${file.id}`);
  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <h2 id={headingId}>{title}</h2>
      <p className={styles.muted}>
        À déposer par {from === 'supervisor' ? 'l’encadrant' : 'l’étudiant'}.
      </p>
      {latest ? (
        <PdfVersions
          session={session}
          latest={latest}
          listPath={`${base}/documents/${type}/versions`}
          contentPath={(versionId) => `${base}/versions/${versionId}/content`}
        />
      ) : (
        <p className={styles.text}>Pas encore de dépôt.</p>
      )}
      {session.personId === uploader && !file.defenseId && (
        <PdfUpload
          label={`${title} : ${latest ? 'nouvelle version' : 'fichier'}`}
          hint={latest && 'La version actuelle reste dans l’historique.'}
          submitLabel={upload}
          variant={primary ? 'primary' : 'secondary'}
          path={`${base}/documents/${type}`}
          onUploaded={onUploaded}
        />
      )}
    </section>
  );
}

/** Un dossier de PFE : qui, l'état, et les trois pièces avec ce que la personne peut y faire. */
export function FileView({
  session,
  file,
  reload,
}: {
  session: Session;
  file: PfeFile;
  reload: () => void;
}) {
  const name = useNames(session, [file.studentId, file.supervisorId]);
  const { notice, announce } = useNotice();
  const firstDue = file.missingDocuments.find(
    (type) =>
      session.personId ===
      (DOCUMENTS[type].from === 'supervisor' ? file.supervisorId : file.studentId),
  );
  return (
    <>
      {notice}
      <dl className={styles.details}>
        <dt>Étudiant</dt>
        <dd>{name(file.studentId)}</dd>
        <dt>Sujet</dt>
        <dd>
          <a href={pagePath(`/sujets/${file.subjectId}`)}>{file.subjectTitle}</a>
        </dd>
        <dt>Encadrant</dt>
        <dd>{name(file.supervisorId)}</dd>
        <dt>Année universitaire</dt>
        <dd>{file.academicYear}</dd>
        <dt>Affecté le</dt>
        <dd>{formatDate(file.assignedAt)}</dd>
        <dt>Dossier</dt>
        <dd>
          <FileStatus file={file} />
        </dd>
      </dl>
      {file.defenseId ? (
        <Alert title="Soutenance programmée">
          <p>
            Les pièces ne peuvent plus être remplacées ; les versions déposées restent lisibles.
          </p>
          <a href={pagePath(`/soutenances/${file.defenseId}`)}>Voir la soutenance</a>
        </Alert>
      ) : (
        isAdmin(session) && <ScheduleAction file={file} />
      )}
      {DOCUMENT_TYPES.map((type) => (
        <DocumentSection
          key={type}
          session={session}
          file={file}
          type={type}
          primary={type === firstDue}
          onUploaded={() => {
            announce(`Pièce déposée : ${DOCUMENTS[type].title}.`);
            reload();
          }}
        />
      ))}
    </>
  );
}
