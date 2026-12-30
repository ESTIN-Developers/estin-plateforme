'use client';

import { useEffect, useState } from 'react';
import { Alert, Button, PageHeader, apiGet, apiSend, type ModulePageProps } from '@estin/shell-ui';
import { formatFileSize } from '../dossiers/labels';
import { getErrorMessage } from '../lib/api-errors';
import { formatDateTime } from '../lib/format';
import { isAdmin, useIdentity } from '../lib/use-identity';
import { subjectsNavItems } from '../subjects/subject-list-page';
import { Badge } from '../ui/badge';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { ModuleNav } from '../ui/module-nav';
import { ErrorState, LoadingState } from '../ui/page-states';
import { PdfUpload } from '../ui/pdf-upload';
import { TextAreaField } from '../ui/text-area';
import styles from '../ui/ui.module.css';
import {
  DEFENSE_STATUS_LABELS,
  DEFENSE_STATUS_TONES,
  canArchiveDefense,
  canUploadReport,
  isJuryPresident,
  reportDownloadUrl,
} from './labels';
import { uploadDefenseReportPdf } from './report-upload-client';
import type { Defense, DefenseReportListResponse, DefenseReportVersion } from './types';

export function DefenseDetailView({
  defense,
  reports,
  canManage,
  canSeeReports,
  submitting = false,
  reportError,
  onMarkHeld,
  onRequestCancel,
  onArchive,
  onUploadReport,
}: {
  defense: Defense;
  reports: DefenseReportVersion[] | null;
  canManage: boolean;
  canSeeReports: boolean;
  submitting?: boolean;
  reportError?: string | null;
  onMarkHeld?: () => void;
  onRequestCancel?: () => void;
  onArchive?: () => void;
  onUploadReport?: (file: File) => void;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ds-space-4)' }}>
      <section className={styles['section']}>
        <div className={styles['cardHeader']}>
          <Badge tone={DEFENSE_STATUS_TONES[defense.status]}>
            {defense.archivedAt ? 'Archivée' : DEFENSE_STATUS_LABELS[defense.status]}
          </Badge>
          <span className={styles['cardMeta']}>Salle : {defense.roomId}</span>
        </div>

        <dl className={styles['definitionList']}>
          <div>
            <dt className={styles['definitionTerm']}>Début</dt>
            <dd className={styles['definitionValue']}>{formatDateTime(defense.startsAt)}</dd>
          </div>
          <div>
            <dt className={styles['definitionTerm']}>Fin</dt>
            <dd className={styles['definitionValue']}>{formatDateTime(defense.endsAt)}</dd>
          </div>
          <div>
            <dt className={styles['definitionTerm']}>Composition du jury</dt>
            <dd className={styles['definitionValue']}>
              <ul>
                {defense.jury.map((m) => (
                  <li key={m.teacherId}>
                    {m.teacherId} {m.isPresident ? '— Président' : '— Membre'}
                  </li>
                ))}
              </ul>
            </dd>
          </div>
          {defense.cancelledReason && (
            <div>
              <dt className={styles['definitionTerm']}>Motif d’annulation</dt>
              <dd className={styles['definitionValue']}>{defense.cancelledReason}</dd>
            </div>
          )}
          {defense.archivedAt && (
            <div>
              <dt className={styles['definitionTerm']}>Archivée le</dt>
              <dd className={styles['definitionValue']}>{formatDateTime(defense.archivedAt)}</dd>
            </div>
          )}
        </dl>

        {canManage && (
          <div className={styles['actions']}>
            {defense.status === 'scheduled' && onMarkHeld && (
              <Button disabled={submitting} onClick={onMarkHeld}>
                Marquer tenue
              </Button>
            )}
            {defense.status === 'scheduled' && onRequestCancel && (
              <Button variant="danger" disabled={submitting} onClick={onRequestCancel}>
                Annuler la soutenance
              </Button>
            )}
            {canArchiveDefense(defense) && onArchive && (
              <Button disabled={submitting} onClick={onArchive}>
                Archiver la soutenance
              </Button>
            )}
          </div>
        )}
      </section>

      {canSeeReports && (
        <section className={styles['section']}>
          <h2 className={styles['sectionTitle']}>Rapport de soutenance (PDF)</h2>
          <p className={styles['cardMeta']}>
            Accès réservé à l’administration et au président du jury. Aucune note n’est stockée dans
            ce module.
          </p>

          {reports && reports.length > 0 ? (
            <ol className={styles['timeline']}>
              {reports.map((rep) => (
                <li key={rep.id} className={styles['timelineItem']}>
                  <strong>
                    {rep.fileName} (v{rep.version})
                  </strong>
                  <p className={styles['cardMeta']}>
                    Déposé par {rep.uploadedBy} le {formatDateTime(rep.createdAt)} ·{' '}
                    {formatFileSize(rep.sizeBytes)}
                  </p>
                  <a
                    className={styles['inlineLink']}
                    href={reportDownloadUrl(rep.id)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Télécharger le rapport PDF
                  </a>
                </li>
              ))}
            </ol>
          ) : (
            <p className={styles['cardMeta']}>Aucun rapport déposé pour le moment.</p>
          )}

          {canUploadReport(defense) && onUploadReport && (
            <PdfUpload
              idPrefix={`report-${defense.id}`}
              label="Déposer le rapport officiel (PDF)"
              submitLabel="Déposer le rapport"
              submitting={submitting}
              error={reportError}
              onUpload={onUploadReport}
            />
          )}
        </section>
      )}
    </div>
  );
}

export function DefenseDetailPage({ params }: ModulePageProps) {
  const id = params['id'] ?? '';
  const identity = useIdentity();
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadState, setLoadState] = useState<
    | { kind: 'loading' }
    | { kind: 'ready'; defense: Defense; reports: DefenseReportVersion[] | null }
    | { kind: 'error'; message: string }
  >({ kind: 'loading' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const user = identity.kind === 'ready' ? identity.user : null;
  const admin = user ? isAdmin(user) : false;

  useEffect(() => {
    if (!user || !id) return;
    let active = true;
    const encodedId = encodeURIComponent(id);

    apiGet<Defense>(`/api/v1/pfe-iris/defenses/${encodedId}`)
      .then(async (defense) => {
        if (!active) return;
        let reports: DefenseReportVersion[] | null = null;
        if (admin || isJuryPresident(defense, user.personId)) {
          try {
            const res = await apiGet<DefenseReportListResponse>(
              `/api/v1/pfe-iris/defenses/${encodedId}/reports`,
            );
            reports = res.data;
          } catch {
            reports = [];
          }
        }
        if (active) setLoadState({ kind: 'ready', defense, reports });
      })
      .catch((err: unknown) => {
        if (active) setLoadState({ kind: 'error', message: getErrorMessage(err) });
      });

    return () => {
      active = false;
    };
  }, [user, admin, id, refreshKey]);

  const runAction = async (path: string, message: string, body?: unknown) => {
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      await apiSend<Defense>(
        'POST',
        `/api/v1/pfe-iris/defenses/${encodeURIComponent(id)}${path}`,
        body,
      );
      setSuccess(message);
      setRefreshKey((k) => k + 1);
    } catch (err: unknown) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleUploadReport = async (file: File) => {
    setSubmitting(true);
    setReportError(null);
    setSuccess(null);
    try {
      await uploadDefenseReportPdf(id, file);
      setSuccess('Rapport de soutenance déposé.');
      setRefreshKey((k) => k + 1);
    } catch (err: unknown) {
      setReportError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (identity.kind === 'loading') {
    return (
      <>
        <PageHeader title="Soutenance" />
        <LoadingState />
      </>
    );
  }
  if (identity.kind === 'error') {
    return (
      <>
        <PageHeader title="Soutenance" />
        <ErrorState message={identity.message} />
      </>
    );
  }

  return (
    <>
      <ModuleNav items={subjectsNavItems(identity.user, 'soutenances')} />
      <PageHeader
        title="Détail de la soutenance"
        actions={
          <a className="ds-button ds-button--secondary" href="/pfe-iris/soutenances">
            Retour aux soutenances
          </a>
        }
      />

      {success && (
        <Alert tone="success" title="Opération réussie">
          {success}
        </Alert>
      )}
      {error && (
        <Alert tone="error" title="Action impossible">
          {error}
        </Alert>
      )}

      {loadState.kind === 'loading' && <LoadingState />}
      {loadState.kind === 'error' && <ErrorState message={loadState.message} />}
      {loadState.kind === 'ready' && (
        <DefenseDetailView
          defense={loadState.defense}
          reports={loadState.reports}
          canManage={admin}
          canSeeReports={admin || isJuryPresident(loadState.defense, identity.user.personId)}
          submitting={submitting}
          reportError={reportError}
          onMarkHeld={() => void runAction('/completion', 'Soutenance marquée comme tenue.')}
          onRequestCancel={() => {
            setCancelReason('');
            setCancelOpen(true);
          }}
          onArchive={() => void runAction('/archive', 'Soutenance archivée.')}
          onUploadReport={(file) => void handleUploadReport(file)}
        />
      )}

      <ConfirmDialog
        open={cancelOpen}
        title="Annuler cette soutenance ?"
        confirmLabel="Confirmer l'annulation"
        confirmVariant="danger"
        loading={submitting}
        onConfirm={() => {
          setCancelOpen(false);
          void runAction('/cancellation', 'Soutenance annulée.', { reason: cancelReason.trim() });
        }}
        onCancel={() => setCancelOpen(false)}
      >
        <p>Le remplacement des documents du dossier sera rouvert.</p>
        <TextAreaField
          label="Motif d'annulation"
          name="reason"
          required
          rows={3}
          value={cancelReason}
          onChange={(e) => setCancelReason(e.target.value)}
        />
      </ConfirmDialog>
    </>
  );
}
