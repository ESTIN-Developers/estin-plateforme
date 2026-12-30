'use client';

import { useEffect, useState } from 'react';
import { Alert, PageHeader, apiGet, type ModulePageProps } from '@estin/shell-ui';
import { getErrorMessage } from '../lib/api-errors';
import { formatDateTime } from '../lib/format';
import { isAdmin, useIdentity } from '../lib/use-identity';
import { subjectsNavItems } from '../subjects/subject-list-page';
import { Badge } from '../ui/badge';
import { ModuleNav } from '../ui/module-nav';
import { ErrorState, LoadingState } from '../ui/page-states';
import { PdfUpload } from '../ui/pdf-upload';
import styles from '../ui/ui.module.css';
import {
  DOCUMENT_TYPE_LABELS,
  DOCUMENT_TYPE_OWNER_LABELS,
  canUserUploadType,
  documentDownloadUrl,
  formatFileSize,
  missingDocumentTypes,
} from './labels';
import type { DocumentType, DocumentVersion, Dossier, DossierHistoryResponse } from './types';
import { uploadDossierPdf } from './upload-client';

export function DossierDetailView({
  dossier,
  currentUserId,
  history,
  submittingType,
  uploadErrors = {},
  successMessage,
  onUpload,
}: {
  dossier: Dossier;
  currentUserId: string;
  history: DocumentVersion[] | null;
  submittingType?: DocumentType | null;
  uploadErrors?: Partial<Record<DocumentType, string>>;
  successMessage?: string | null;
  onUpload?: (type: DocumentType, file: File) => void;
}) {
  const missing = missingDocumentTypes(dossier);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ds-space-4)' }}>
      {successMessage && (
        <Alert tone="success" title="Dépôt enregistré">
          {successMessage}
        </Alert>
      )}

      {dossier.complete ? (
        <Alert tone="success" title="Dossier complet (3/3)">
          Les trois pièces obligatoires sont présentes dans le dossier.
        </Alert>
      ) : (
        <Alert tone="warning" title="Dossier incomplet">
          Pièces manquantes : {missing.map((t) => DOCUMENT_TYPE_LABELS[t]).join(', ')}.
        </Alert>
      )}

      {dossier.defenseId !== null && (
        <Alert tone="info" title="Remplacement verrouillé">
          Une soutenance est programmée ou tenue pour ce dossier : les documents ne peuvent plus
          être remplacés tant que la soutenance n’est pas annulée.
        </Alert>
      )}

      <section className={styles['section']}>
        <h2 className={styles['sectionTitle']}>Informations du dossier</h2>
        <dl className={styles['definitionList']}>
          <div>
            <dt className={styles['definitionTerm']}>Étudiant</dt>
            <dd className={styles['definitionValue']}>{dossier.studentId}</dd>
          </div>
          <div>
            <dt className={styles['definitionTerm']}>Encadrant</dt>
            <dd className={styles['definitionValue']}>{dossier.supervisorId}</dd>
          </div>
          <div>
            <dt className={styles['definitionTerm']}>Sujet</dt>
            <dd className={styles['definitionValue']}>
              <a className={styles['inlineLink']} href={`/pfe-iris/sujets/${dossier.subjectId}`}>
                Consulter le sujet
              </a>
            </dd>
          </div>
        </dl>
      </section>

      {dossier.documents.map((slot) => {
        const allowUpload = Boolean(
          onUpload && canUserUploadType(dossier, currentUserId, slot.type),
        );
        return (
          <section key={slot.type} className={styles['section']}>
            <div className={styles['cardHeader']}>
              <h2 className={styles['sectionTitle']}>{DOCUMENT_TYPE_LABELS[slot.type]}</h2>
              <Badge tone={slot.present ? 'success' : 'warning'}>
                {slot.present ? 'Déposé' : 'Manquant'}
              </Badge>
            </div>
            <p className={styles['cardMeta']}>
              Déposant autorisé : {DOCUMENT_TYPE_OWNER_LABELS[slot.type]}
            </p>

            {slot.latestVersion ? (
              <div className={styles['actions']}>
                <span>
                  <strong>{slot.latestVersion.fileName}</strong> (v{slot.latestVersion.version} ·{' '}
                  {formatFileSize(slot.latestVersion.sizeBytes)} · par{' '}
                  {slot.latestVersion.uploadedBy} le {formatDateTime(slot.latestVersion.createdAt)})
                </span>
                <a
                  className={styles['inlineLink']}
                  href={documentDownloadUrl(slot.latestVersion.id)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Télécharger le PDF
                </a>
              </div>
            ) : (
              <p className={styles['cardMeta']}>Aucun fichier déposé pour le moment.</p>
            )}

            {allowUpload && onUpload && (
              <PdfUpload
                idPrefix={`${dossier.assignmentId}-${slot.type}`}
                label={slot.present ? 'Remplacer par une nouvelle version' : 'Déposer le document'}
                submitLabel={slot.present ? 'Remplacer' : 'Déposer'}
                submitting={submittingType === slot.type}
                error={uploadErrors[slot.type]}
                onUpload={(file) => onUpload(slot.type, file)}
              />
            )}
          </section>
        );
      })}

      {history !== null && (
        <section className={styles['section']}>
          <h2 className={styles['sectionTitle']}>Historique des dépôts et remplacements</h2>
          {history.length === 0 ? (
            <p className={styles['cardMeta']}>Aucun dépôt enregistré pour ce dossier.</p>
          ) : (
            <ol className={styles['timeline']}>
              {history.map((version) => (
                <li key={version.id} className={styles['timelineItem']}>
                  <strong>
                    {DOCUMENT_TYPE_LABELS[version.type]} — v{version.version} ({version.fileName})
                  </strong>
                  <p className={styles['cardMeta']}>
                    Par {version.uploadedBy} · Le {formatDateTime(version.createdAt)} ·{' '}
                    {formatFileSize(version.sizeBytes)}
                  </p>
                  <a
                    className={styles['inlineLink']}
                    href={documentDownloadUrl(version.id)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Télécharger cette version
                  </a>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}

export function DossierDetailPage({ params }: ModulePageProps) {
  const id = params['id'] ?? '';
  const identity = useIdentity();
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadState, setLoadState] = useState<
    | { kind: 'loading' }
    | { kind: 'ready'; dossier: Dossier; history: DocumentVersion[] | null }
    | { kind: 'error'; message: string }
  >({ kind: 'loading' });
  const [submittingType, setSubmittingType] = useState<DocumentType | null>(null);
  const [uploadErrors, setUploadErrors] = useState<Partial<Record<DocumentType, string>>>({});
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const user = identity.kind === 'ready' ? identity.user : null;
  const admin = user ? isAdmin(user) : false;

  useEffect(() => {
    if (!user || !id) return;
    let active = true;
    const encodedId = encodeURIComponent(id);

    apiGet<Dossier>(`/api/v1/pfe-iris/dossiers/${encodedId}`)
      .then(async (dossier) => {
        if (!active) return;
        let history: DocumentVersion[] | null = null;
        if (admin) {
          try {
            const response = await apiGet<DossierHistoryResponse>(
              `/api/v1/pfe-iris/dossiers/${encodedId}/history`,
            );
            history = response.data;
          } catch {
            history = [];
          }
        }
        if (active) setLoadState({ kind: 'ready', dossier, history });
      })
      .catch((error: unknown) => {
        if (active) setLoadState({ kind: 'error', message: getErrorMessage(error) });
      });

    return () => {
      active = false;
    };
  }, [user, admin, id, refreshKey]);

  const handleUpload = async (type: DocumentType, file: File) => {
    setSubmittingType(type);
    setUploadErrors((prev) => ({ ...prev, [type]: undefined }));
    setSuccessMessage(null);
    try {
      const version = await uploadDossierPdf(id, type, file);
      setSuccessMessage(
        `${DOCUMENT_TYPE_LABELS[type]} déposé (version ${version.version} : ${version.fileName}).`,
      );
      setRefreshKey((k) => k + 1);
    } catch (error: unknown) {
      setUploadErrors((prev) => ({ ...prev, [type]: getErrorMessage(error) }));
    } finally {
      setSubmittingType(null);
    }
  };

  if (identity.kind === 'loading') {
    return (
      <>
        <PageHeader title="Dossier PFE" />
        <LoadingState />
      </>
    );
  }
  if (identity.kind === 'error') {
    return (
      <>
        <PageHeader title="Dossier PFE" />
        <ErrorState message={identity.message} />
      </>
    );
  }

  return (
    <>
      <ModuleNav items={subjectsNavItems(identity.user, 'dossiers')} />
      <PageHeader
        title="Dossier PFE"
        description="Consultez les pièces requises et déposez les documents PDF de votre responsabilité."
        actions={
          <a className="ds-button ds-button--secondary" href="/pfe-iris/dossiers">
            Retour aux dossiers
          </a>
        }
      />

      {loadState.kind === 'loading' && <LoadingState message="Chargement du dossier…" />}
      {loadState.kind === 'error' && <ErrorState message={loadState.message} />}
      {loadState.kind === 'ready' && (
        <DossierDetailView
          dossier={loadState.dossier}
          currentUserId={identity.user.personId}
          history={loadState.history}
          submittingType={submittingType}
          uploadErrors={uploadErrors}
          successMessage={successMessage}
          onUpload={(type, file) => void handleUpload(type, file)}
        />
      )}
    </>
  );
}
