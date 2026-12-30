'use client';

import { useEffect, useState } from 'react';
import { Alert, PageHeader, apiGet } from '@estin/shell-ui';
import { getErrorMessage } from '../lib/api-errors';
import { formatDateTime } from '../lib/format';
import { isTeacher, useIdentity } from '../lib/use-identity';
import { subjectsNavItems } from '../subjects/subject-list-page';
import { Badge } from '../ui/badge';
import { ModuleNav } from '../ui/module-nav';
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from '../ui/page-states';
import { PdfUpload } from '../ui/pdf-upload';
import styles from '../ui/ui.module.css';
import { documentDownloadUrl, formatFileSize } from './labels';
import type { Dossier, DossierListResponse } from './types';
import { uploadDossierPdf } from './upload-client';

export function AuthorizationsView({
  dossiers,
  submittingId,
  errors = {},
  successMessage,
  onUpload,
}: {
  dossiers: Dossier[];
  submittingId?: string | null;
  errors?: Record<string, string>;
  successMessage?: string | null;
  onUpload?: (assignmentId: string, file: File) => void;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ds-space-4)' }}>
      {successMessage && (
        <Alert tone="success" title="Autorisation déposée">
          {successMessage}
        </Alert>
      )}
      {dossiers.length === 0 ? (
        <EmptyState
          title="Aucun étudiant encadré"
          description="Les autorisations de soutenance apparaîtront ici dès qu’un étudiant vous sera affecté."
        />
      ) : (
        dossiers.map((dossier) => {
          const authSlot = dossier.documents.find((d) => d.type === 'authorization');
          const present = authSlot?.present ?? false;
          const locked = dossier.defenseId !== null;
          return (
            <section key={dossier.assignmentId} className={styles['section']}>
              <div className={styles['cardHeader']}>
                <h2 className={styles['sectionTitle']}>Étudiant : {dossier.studentId}</h2>
                <Badge tone={present ? 'success' : 'warning'}>
                  {present ? 'Déposée' : 'À déposer'}
                </Badge>
              </div>
              <p className={styles['cardMeta']}>
                <a
                  className={styles['inlineLink']}
                  href={`/pfe-iris/dossiers/${dossier.assignmentId}`}
                >
                  Ouvrir le dossier complet
                </a>
              </p>

              {authSlot?.latestVersion && (
                <div className={styles['actions']}>
                  <span>
                    <strong>{authSlot.latestVersion.fileName}</strong> (v
                    {authSlot.latestVersion.version} ·{' '}
                    {formatFileSize(authSlot.latestVersion.sizeBytes)} · le{' '}
                    {formatDateTime(authSlot.latestVersion.createdAt)})
                  </span>
                  <a
                    className={styles['inlineLink']}
                    href={documentDownloadUrl(authSlot.latestVersion.id)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Télécharger
                  </a>
                </div>
              )}

              {locked ? (
                <p className={styles['cardMeta']}>
                  Remplacement verrouillé : une soutenance est déjà programmée ou tenue.
                </p>
              ) : (
                onUpload && (
                  <PdfUpload
                    idPrefix={`auth-${dossier.assignmentId}`}
                    label={
                      present
                        ? 'Remplacer l’autorisation signée'
                        : 'Déposer l’autorisation de soutenance signée'
                    }
                    submitLabel={present ? 'Remplacer' : 'Déposer l’autorisation'}
                    submitting={submittingId === dossier.assignmentId}
                    error={errors[dossier.assignmentId]}
                    onUpload={(file) => onUpload(dossier.assignmentId, file)}
                  />
                )
              )}
            </section>
          );
        })
      )}
    </div>
  );
}

export function AuthorizationsPage() {
  const identity = useIdentity();
  const [refreshKey, setRefreshKey] = useState(0);
  const [result, setResult] = useState<
    | { kind: 'loading' }
    | { kind: 'ready'; dossiers: Dossier[] }
    | { kind: 'error'; message: string }
  >({ kind: 'loading' });
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const user = identity.kind === 'ready' ? identity.user : null;
  const teacher = user ? isTeacher(user) : false;

  useEffect(() => {
    if (!user || !teacher) return;
    let active = true;
    apiGet<DossierListResponse>('/api/v1/pfe-iris/dossiers?pageSize=100')
      .then((res) => {
        if (!active) return;
        setResult({
          kind: 'ready',
          dossiers: res.data.filter((d) => d.supervisorId === user.personId),
        });
      })
      .catch((error: unknown) => {
        if (active) setResult({ kind: 'error', message: getErrorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [user, teacher, refreshKey]);

  const handleUpload = async (assignmentId: string, file: File) => {
    setSubmittingId(assignmentId);
    setErrors((prev) => ({ ...prev, [assignmentId]: '' }));
    setSuccessMessage(null);
    try {
      const version = await uploadDossierPdf(assignmentId, 'authorization', file);
      setSuccessMessage(`Autorisation déposée (v${version.version} : ${version.fileName}).`);
      setRefreshKey((k) => k + 1);
    } catch (error: unknown) {
      setErrors((prev) => ({ ...prev, [assignmentId]: getErrorMessage(error) }));
    } finally {
      setSubmittingId(null);
    }
  };

  if (identity.kind === 'loading') {
    return (
      <>
        <PageHeader title="Autorisations de soutenance" />
        <LoadingState />
      </>
    );
  }
  if (identity.kind === 'error') {
    return (
      <>
        <PageHeader title="Autorisations de soutenance" />
        <ErrorState message={identity.message} />
      </>
    );
  }
  if (!teacher) {
    return (
      <>
        <ModuleNav items={subjectsNavItems(identity.user, '')} />
        <PageHeader title="Autorisations de soutenance" />
        <ForbiddenState message="Seuls les enseignants encadrants peuvent déposer des autorisations de soutenance." />
      </>
    );
  }

  return (
    <>
      <ModuleNav items={subjectsNavItems(identity.user, 'autorisations')} />
      <PageHeader
        title="Autorisations de soutenance"
        description="Déposez une autorisation signée (PDF) pour chacun de vos étudiants affectés."
      />
      {result.kind === 'loading' && <LoadingState message="Chargement des dossiers…" />}
      {result.kind === 'error' && <ErrorState message={result.message} />}
      {result.kind === 'ready' && (
        <AuthorizationsView
          dossiers={result.dossiers}
          submittingId={submittingId}
          errors={errors}
          successMessage={successMessage}
          onUpload={(assignmentId, file) => void handleUpload(assignmentId, file)}
        />
      )}
    </>
  );
}
