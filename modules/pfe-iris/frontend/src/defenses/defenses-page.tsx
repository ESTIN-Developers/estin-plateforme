'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Button, DataTable, PageHeader, apiGet } from '@estin/shell-ui';
import type { Dossier, DossierListResponse } from '../dossiers/types';
import { ExportBar } from '../follow-up/export-bar';
import { getErrorMessage } from '../lib/api-errors';
import { formatDateTime } from '../lib/format';
import { isAdmin, useIdentity } from '../lib/use-identity';
import { subjectsNavItems } from '../subjects/subject-list-page';
import { Badge } from '../ui/badge';
import { ModuleNav } from '../ui/module-nav';
import { EmptyState, ErrorState, LoadingState } from '../ui/page-states';
import { SelectField } from '../ui/select';
import styles from '../ui/ui.module.css';
import { DEFENSE_STATUS_LABELS, DEFENSE_STATUS_OPTIONS, DEFENSE_STATUS_TONES } from './labels';
import type { Defense, DefenseListResponse } from './types';

export function DefensesListView({
  defenses,
  schedulableDossiers,
  isAdminView,
  emptyFiltered,
  onReset,
}: {
  defenses: Defense[];
  schedulableDossiers: Dossier[];
  isAdminView: boolean;
  emptyFiltered: boolean;
  onReset: () => void;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ds-space-6)' }}>
      {defenses.length === 0 ? (
        <EmptyState
          title={emptyFiltered ? 'Aucune soutenance trouvée' : 'Aucune soutenance programmée'}
          description={
            emptyFiltered
              ? 'Modifiez le filtre de statut pour afficher d’autres soutenances.'
              : 'Les soutenances programmées apparaîtront ici.'
          }
          action={
            emptyFiltered ? (
              <Button variant="secondary" onClick={onReset}>
                Réinitialiser les filtres
              </Button>
            ) : undefined
          }
        />
      ) : (
        <DataTable<Defense>
          caption="Soutenances"
          rows={defenses}
          getRowKey={(row) => row.id}
          columns={[
            { key: 'startsAt', header: 'Début', render: (row) => formatDateTime(row.startsAt) },
            { key: 'endsAt', header: 'Fin', render: (row) => formatDateTime(row.endsAt) },
            { key: 'roomId', header: 'Salle' },
            {
              key: 'jury',
              header: 'Jury',
              render: (row) =>
                row.jury
                  .map((m) => (m.isPresident ? `${m.teacherId} (P)` : m.teacherId))
                  .join(', '),
            },
            {
              key: 'status',
              header: 'Statut',
              render: (row) => (
                <Badge tone={DEFENSE_STATUS_TONES[row.status]}>
                  {row.archivedAt ? 'Archivée' : DEFENSE_STATUS_LABELS[row.status]}
                </Badge>
              ),
            },
            {
              key: 'actions',
              header: 'Action',
              render: (row) => (
                <a className={styles['inlineLink']} href={`/pfe-iris/soutenances/${row.id}`}>
                  Consulter
                </a>
              ),
            },
          ]}
        />
      )}

      {isAdminView && schedulableDossiers.length > 0 && (
        <section className={styles['section']}>
          <h2 className={styles['sectionTitle']}>Dossiers prêts à programmer</h2>
          <DataTable<Dossier>
            caption="Dossiers complets sans soutenance active"
            rows={schedulableDossiers}
            getRowKey={(row) => row.assignmentId}
            columns={[
              { key: 'studentId', header: 'Étudiant' },
              { key: 'supervisorId', header: 'Encadrant' },
              {
                key: 'actions',
                header: 'Action',
                render: (row) => (
                  <a
                    className={styles['inlineLink']}
                    href={`/pfe-iris/soutenances/programmer/${row.assignmentId}`}
                  >
                    Programmer la soutenance
                  </a>
                ),
              },
            ]}
          />
        </section>
      )}
    </div>
  );
}

export function DefensesPage() {
  const identity = useIdentity();
  const [draftStatus, setDraftStatus] = useState('');
  const [appliedStatus, setAppliedStatus] = useState('');
  const [result, setResult] = useState<
    | { kind: 'loading' }
    | { kind: 'ready'; defenses: Defense[]; schedulable: Dossier[] }
    | { kind: 'error'; message: string }
  >({ kind: 'loading' });

  const user = identity.kind === 'ready' ? identity.user : null;
  const admin = user ? isAdmin(user) : false;

  useEffect(() => {
    if (!user) return;
    let active = true;
    const params = new URLSearchParams({ pageSize: '100' });
    if (appliedStatus) params.set('status', appliedStatus);

    Promise.all([
      apiGet<DefenseListResponse>(`/api/v1/pfe-iris/defenses?${params.toString()}`),
      admin
        ? apiGet<DossierListResponse>('/api/v1/pfe-iris/dossiers?complete=true&pageSize=100')
        : Promise.resolve({
            data: [],
            pagination: { page: 1, pageSize: 100, total: 0, totalPages: 1 },
          }),
    ])
      .then(([defRes, dosRes]) => {
        if (!active) return;
        const schedulable = dosRes.data.filter((d) => d.defenseId === null);
        setResult({ kind: 'ready', defenses: defRes.data, schedulable });
      })
      .catch((error: unknown) => {
        if (active) setResult({ kind: 'error', message: getErrorMessage(error) });
      });

    return () => {
      active = false;
    };
  }, [user, admin, appliedStatus]);

  const handleFilter = (event: FormEvent) => {
    event.preventDefault();
    setResult({ kind: 'loading' });
    setAppliedStatus(draftStatus);
  };

  const handleReset = () => {
    setResult({ kind: 'loading' });
    setDraftStatus('');
    setAppliedStatus('');
  };

  if (identity.kind === 'loading') {
    return (
      <>
        <PageHeader title="Soutenances" />
        <LoadingState />
      </>
    );
  }
  if (identity.kind === 'error') {
    return (
      <>
        <PageHeader title="Soutenances" />
        <ErrorState message={identity.message} />
      </>
    );
  }

  return (
    <>
      <ModuleNav items={subjectsNavItems(identity.user, 'soutenances')} />
      <PageHeader
        title="Soutenances"
        description="Consultez les dates, horaires, salles et jurys des soutenances."
        actions={
          admin ? (
            <a className="ds-button ds-button--secondary" href="/pfe-iris/planification">
              Planification
            </a>
          ) : undefined
        }
      />

      <form className={styles['filters']} onSubmit={handleFilter} role="search">
        <SelectField
          label="Statut"
          name="status"
          placeholder="Tous les statuts"
          options={DEFENSE_STATUS_OPTIONS}
          value={draftStatus}
          onChange={(e) => setDraftStatus(e.target.value)}
        />
        <div className={styles['filterActions']}>
          <Button type="submit">Filtrer</Button>
          <Button variant="secondary" onClick={handleReset}>
            Réinitialiser
          </Button>
        </div>
      </form>

      {admin && (
        <ExportBar reportType="defenses" filters={{ status: appliedStatus || undefined }} />
      )}

      {result.kind === 'loading' && <LoadingState message="Chargement des soutenances…" />}
      {result.kind === 'error' && <ErrorState message={result.message} />}
      {result.kind === 'ready' && (
        <DefensesListView
          defenses={result.defenses}
          schedulableDossiers={result.schedulable}
          isAdminView={admin}
          emptyFiltered={Boolean(appliedStatus)}
          onReset={handleReset}
        />
      )}
    </>
  );
}
