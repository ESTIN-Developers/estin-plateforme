'use client';

import { useCallback, useState } from 'react';
import { DataTable, FilterGroup, PageHeader, keepRefs, type DataTableColumn } from '../../ui';
import { listSubjectsForReview, type SubjectReviewTab, type SubjectSummary } from '../../api';
import { LoadErrorAlert } from '../../components/error-alert';
import { Pager } from '../../components/pager';
import { EMPTY, SUBJECT_STATUS_LABELS, formatDate, nameLabel, plural } from '../../format';
import { replaceLocationSearch, useLocationSearch } from '../../navigation';
import { PATHS } from '../../paths';
import { assignedLabel } from '../../subject-labels';
import { useApiData } from '../../use-api-data';
import { REVIEW_TABS } from './labels';

const PAGE_SIZE = 25;

const DEFAULT_TAB: SubjectReviewTab = 'to-review';

const isTab = (value: string | null): value is SubjectReviewTab =>
  REVIEW_TABS.some((item) => item.tab === value);

/**
 * Sujets de la campagne par onglet de vérification (`administration/sujets`) : à vérifier (du plus
 * anciennement soumis au plus récent), à modifier, validés (et clôturés), refusés. Seuls les sujets
 * validés sont publiés aux étudiants. L'adresse porte l'onglet (`?onglet=validated`) ; elle n'est
 * connue qu'au navigateur.
 */
export function AdminSubjectsPage() {
  const search = useLocationSearch();
  const tab = search?.get('onglet') ?? null;
  return (
    <>
      <PageHeader
        title="Sujets proposés"
        description="Seuls les sujets validés sont publiés aux étudiants. Un refus ou une demande de modifications est toujours motivé."
      />
      {search === null ? (
        <p>Chargement des sujets…</p>
      ) : (
        <ReviewTabs initialTab={isTab(tab) ? tab : DEFAULT_TAB} />
      )}
    </>
  );
}

function ReviewTabs({ initialTab }: { initialTab: SubjectReviewTab }) {
  const [tab, setTab] = useState<SubjectReviewTab>(initialTab);
  const [page, setPage] = useState(1);
  // L'onglet accompagne sa page : pendant le chargement d'un autre onglet, le tableau affiché garde
  // le titre et les colonnes des sujets qu'il montre.
  const load = useCallback(
    () =>
      listSubjectsForReview({ tab, page, pageSize: PAGE_SIZE }).then((subjects) => ({
        tab,
        subjects,
      })),
    [tab, page],
  );
  const { state } = useApiData(load);
  const shown = state.status === 'ready' ? state.data.tab : tab;
  const caption = REVIEW_TABS.find((item) => item.tab === shown)?.caption ?? 'Sujets';

  const choose = (next: SubjectReviewTab) => {
    setTab(next);
    setPage(1);
    replaceLocationSearch({ onglet: next === DEFAULT_TAB ? undefined : next });
  };

  return (
    <>
      <FilterGroup
        look="tabs"
        label="Onglets de vérification"
        options={REVIEW_TABS.map((item) => ({ value: item.tab, label: item.label }))}
        value={tab}
        onChange={choose}
      />
      {state.status === 'loading' && <p>Chargement des sujets…</p>}
      {state.status === 'error' && (
        <LoadErrorAlert error={state.error} title="Sujets indisponibles" />
      )}
      {state.status === 'ready' && (
        <>
          <p aria-live="polite">
            {plural(state.data.subjects.pagination.totalItems, 'sujet', 'sujets')}
          </p>
          <DataTable<SubjectSummary>
            caption={caption}
            columns={columnsFor(shown)}
            rows={state.data.subjects.data}
            getRowKey={(row) => row.ref}
            emptyMessage={
              shown === 'to-review'
                ? 'Aucun sujet à vérifier\u00a0: tous les sujets soumis ont reçu une décision.'
                : 'Aucun sujet dans cet onglet.'
            }
          />
          <Pager
            pagination={state.data.subjects.pagination}
            label="Pages des sujets"
            noun={['sujet', 'sujets']}
            onPageChange={setPage}
          />
        </>
      )}
    </>
  );
}

/** Colonnes selon l'onglet : date de mise à jour à vérifier, affectés pour les sujets publiés. */
function columnsFor(tab: SubjectReviewTab): DataTableColumn<SubjectSummary>[] {
  const columns: DataTableColumn<SubjectSummary>[] = [
    {
      key: 'title',
      header: 'Sujet',
      render: (row) => <a href={PATHS.adminSubject(row.ref)}>{keepRefs(row.title ?? row.ref)}</a>,
    },
    { key: 'ref', header: 'Cote', nowrap: true },
    { key: 'supervisor', header: 'Enseignant', render: (row) => nameLabel(row.supervisor) },
    { key: 'domain', header: 'Domaine', render: (row) => row.domain ?? EMPTY },
    tab === 'validated'
      ? { key: 'assigned', header: 'Affectés', render: (row) => assignedLabel(row) }
      : {
          key: 'updatedAt',
          header: 'Mis à jour le',
          nowrap: true,
          render: (row) => formatDate(row.updatedAt),
        },
    { key: 'status', header: 'Statut', render: (row) => SUBJECT_STATUS_LABELS[row.status] },
  ];
  if (tab === 'to-review') {
    columns.push({
      key: 'action',
      header: 'Action',
      render: (row) => (
        <a href={PATHS.adminSubject(row.ref)} aria-label={`Examiner le sujet ${row.ref}`}>
          Examiner
        </a>
      ),
    });
  }
  return columns;
}
