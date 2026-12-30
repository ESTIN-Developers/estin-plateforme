'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Button, DataTable, PageHeader, apiGet } from '@estin/shell-ui';
import { ExportBar } from '../follow-up/export-bar';
import { getErrorMessage } from '../lib/api-errors';
import { isAdmin, isTeacher, useIdentity } from '../lib/use-identity';
import { subjectsNavItems } from '../subjects/subject-list-page';
import { Badge } from '../ui/badge';
import { ModuleNav } from '../ui/module-nav';
import { EmptyState, ErrorState, LoadingState } from '../ui/page-states';
import { SelectField } from '../ui/select';
import styles from '../ui/ui.module.css';
import { DOCUMENT_TYPE_LABELS, missingDocumentTypes } from './labels';
import type { Dossier, DossierListResponse } from './types';

function slotBadge(dossier: Dossier, type: 'authorization' | 'thesis' | 'plagiarism_report') {
  const present = dossier.documents.find((d) => d.type === type)?.present ?? false;
  return <Badge tone={present ? 'success' : 'warning'}>{present ? 'Déposé' : 'Manquant'}</Badge>;
}

export function DossiersListView({
  dossiers,
  emptyFiltered,
  onReset,
}: {
  dossiers: Dossier[];
  emptyFiltered: boolean;
  onReset: () => void;
}) {
  if (dossiers.length === 0) {
    return (
      <EmptyState
        title={emptyFiltered ? 'Aucun dossier trouvé' : 'Aucun dossier PFE'}
        description={
          emptyFiltered
            ? 'Modifiez le filtre de complétude pour afficher d’autres dossiers.'
            : 'Les dossiers sont créés automatiquement dès qu’une affectation active existe.'
        }
        action={
          emptyFiltered ? (
            <Button variant="secondary" onClick={onReset}>
              Réinitialiser les filtres
            </Button>
          ) : undefined
        }
      />
    );
  }

  return (
    <DataTable<Dossier>
      caption="Dossiers PFE et complétude documentaire"
      rows={dossiers}
      getRowKey={(row) => row.assignmentId}
      columns={[
        { key: 'studentId', header: 'Étudiant' },
        { key: 'supervisorId', header: 'Encadrant' },
        {
          key: 'authorization',
          header: 'Autorisation',
          render: (row) => slotBadge(row, 'authorization'),
        },
        {
          key: 'thesis',
          header: 'Mémoire final',
          render: (row) => slotBadge(row, 'thesis'),
        },
        {
          key: 'plagiarism',
          header: 'Plagiat',
          render: (row) => slotBadge(row, 'plagiarism_report'),
        },
        {
          key: 'complete',
          header: 'Complétude',
          render: (row) => {
            const missing = missingDocumentTypes(row);
            return row.complete ? (
              <Badge tone="success">Complet (3/3)</Badge>
            ) : (
              <Badge tone="warning">
                Incomplet ({missing.map((t) => DOCUMENT_TYPE_LABELS[t]).join(', ')})
              </Badge>
            );
          },
        },
        {
          key: 'actions',
          header: 'Action',
          render: (row) => (
            <a className={styles['inlineLink']} href={`/pfe-iris/dossiers/${row.assignmentId}`}>
              Ouvrir le dossier
            </a>
          ),
        },
      ]}
    />
  );
}

const COMPLETENESS_OPTIONS = [
  { value: 'true', label: 'Complets (3/3)' },
  { value: 'false', label: 'Incomplets' },
];

export function DossiersPage() {
  const identity = useIdentity();
  const [draftComplete, setDraftComplete] = useState('');
  const [appliedComplete, setAppliedComplete] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<
    | { kind: 'loading' }
    | { kind: 'ready'; response: DossierListResponse }
    | { kind: 'error'; message: string }
  >({ kind: 'loading' });

  const user = identity.kind === 'ready' ? identity.user : null;
  const admin = user ? isAdmin(user) : false;
  const teacher = user ? isTeacher(user) : false;

  useEffect(() => {
    if (!user) return;
    let active = true;
    const params = new URLSearchParams({ page: String(page), pageSize: '20' });
    if (appliedComplete) params.set('complete', appliedComplete);

    apiGet<DossierListResponse>(`/api/v1/pfe-iris/dossiers?${params.toString()}`)
      .then((response) => {
        if (active) setResult({ kind: 'ready', response });
      })
      .catch((error: unknown) => {
        if (active) setResult({ kind: 'error', message: getErrorMessage(error) });
      });

    return () => {
      active = false;
    };
  }, [user, page, appliedComplete]);

  const handleFilter = (event: FormEvent) => {
    event.preventDefault();
    setResult({ kind: 'loading' });
    setPage(1);
    setAppliedComplete(draftComplete);
  };

  const handleReset = () => {
    setResult({ kind: 'loading' });
    setDraftComplete('');
    setAppliedComplete('');
    setPage(1);
  };

  if (identity.kind === 'loading') {
    return (
      <>
        <PageHeader title="Dossiers PFE" />
        <LoadingState />
      </>
    );
  }
  if (identity.kind === 'error') {
    return (
      <>
        <PageHeader title="Dossiers PFE" />
        <ErrorState message={identity.message} />
      </>
    );
  }

  return (
    <>
      <ModuleNav items={subjectsNavItems(identity.user, 'dossiers')} />
      <PageHeader
        title={
          admin ? 'Complétude des dossiers PFE' : teacher ? 'Mes dossiers PFE' : 'Mon dossier PFE'
        }
        description="Suivez la présence des trois documents obligatoires : autorisation de soutenance, mémoire final et rapport de plagiat."
      />

      {(admin || teacher) && (
        <form className={styles['filters']} onSubmit={handleFilter} role="search">
          <SelectField
            label="Complétude"
            name="complete"
            placeholder="Tous les dossiers"
            options={COMPLETENESS_OPTIONS}
            value={draftComplete}
            onChange={(e) => setDraftComplete(e.target.value)}
          />
          <div className={styles['filterActions']}>
            <Button type="submit">Filtrer</Button>
            <Button variant="secondary" onClick={handleReset}>
              Réinitialiser
            </Button>
          </div>
        </form>
      )}

      {admin && (
        <ExportBar reportType="dossiers" filters={{ complete: appliedComplete || undefined }} />
      )}

      {result.kind === 'loading' && <LoadingState message="Chargement des dossiers…" />}
      {result.kind === 'error' && <ErrorState message={result.message} />}
      {result.kind === 'ready' && (
        <>
          <DossiersListView
            dossiers={result.response.data}
            emptyFiltered={Boolean(appliedComplete)}
            onReset={handleReset}
          />
          {result.response.pagination.totalPages > 1 && (
            <div className={styles['pagination']}>
              <span>
                Page {result.response.pagination.page} sur {result.response.pagination.totalPages} (
                {result.response.pagination.total} dossier(s))
              </span>
              <div className={styles['actions']}>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => {
                    setResult({ kind: 'loading' });
                    setPage((p) => Math.max(1, p - 1));
                  }}
                >
                  Précédent
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= result.response.pagination.totalPages}
                  onClick={() => {
                    setResult({ kind: 'loading' });
                    setPage((p) => Math.min(result.response.pagination.totalPages, p + 1));
                  }}
                >
                  Suivant
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
