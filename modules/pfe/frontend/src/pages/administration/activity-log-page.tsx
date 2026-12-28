'use client';

import { useCallback, useRef, useState, type FormEvent } from 'react';
import { Button, DataTable, FilterGroup, PageHeader, TextField } from '../../ui';
import {
  exportActivityLog,
  listActivityLog,
  type ActivityCategory,
  type ActivityEntry,
  type ActivityLogQuery,
} from '../../api';
import { FormErrorAlert } from '../../components/error-alert';
import { Pager } from '../../components/pager';
import { NO_FORM_ERRORS, formErrors, type FormErrors } from '../../errors';
import { EMPTY, authorLabel, formatDateTime, plural } from '../../format';
import { replaceLocationSearch, useLocationSearch } from '../../navigation';
import { useErrorFocus } from '../../submit-focus';
import { useApiData } from '../../use-api-data';
import { ACTIVITY_CATEGORY_LABELS } from './labels';

const PAGE_SIZE = 50;

/** Champs des filtres, nommés comme les paramètres de `listActivityLog` (`query.<nom>`, R42). */
const FILTER_FIELDS = ['q', 'since'] as const;

const CATEGORIES = Object.keys(ACTIVITY_CATEGORY_LABELS) as ActivityCategory[];

interface Filters {
  q: string;
  since: string;
  category: ActivityCategory | '';
}

const NO_FILTERS: Filters = { q: '', since: '', category: '' };

/** Filtres envoyés à l'API (liste et export CSV), sans les valeurs vides. */
function filterQuery(filters: Filters): Omit<ActivityLogQuery, 'page' | 'pageSize'> {
  return {
    ...(filters.q ? { q: filters.q } : {}),
    ...(filters.since ? { since: filters.since } : {}),
    ...(filters.category ? { category: filters.category } : {}),
  };
}

const isCategory = (value: string | null): value is ActivityCategory =>
  CATEGORIES.some((category) => category === value);

/** Filtres lus dans l'adresse (`?q=`, `?depuis=`, `?type=`). */
function filtersOf(search: URLSearchParams): Filters {
  const type = search.get('type');
  return {
    q: search.get('q')?.trim() ?? '',
    since: search.get('depuis')?.trim() ?? '',
    category: isCategory(type) ? type : '',
  };
}

/**
 * Journal des opérations (`administration/journal`), les plus récentes en premier : recherche,
 * type d'opération, date de début, export CSV du journal filtré. Le journal ne se modifie pas.
 * L'adresse porte les filtres (`?q=`, `?depuis=`, `?type=`) ; elle n'est connue qu'au navigateur.
 */
export function AdminActivityLogPage() {
  const search = useLocationSearch();
  return search === null ? (
    <>
      <LogHeader exporting={false} onExport={undefined} />
      <p>Chargement du journal…</p>
    </>
  ) : (
    <ActivityLog initial={filtersOf(search)} />
  );
}

/** En-tête du journal, avec l'export CSV quand les filtres sont connus. */
function LogHeader({
  exporting,
  onExport,
}: {
  exporting: boolean;
  onExport: (() => void) | undefined;
}) {
  return (
    <PageHeader
      title="Journal des opérations"
      description="Validations, affectations, dépôts, programmations et accès refusés. Le journal ne peut pas être modifié."
      actions={
        onExport && (
          <Button variant="secondary" size="sm" loading={exporting} onClick={onExport}>
            Exporter en CSV
          </Button>
        )
      }
    />
  );
}

function ActivityLog({ initial }: { initial: Filters }) {
  const [draft, setDraft] = useState({ q: initial.q, since: initial.since });
  const [filters, setFilters] = useState<Filters>(initial);
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [exportErrors, setExportErrors] = useState<FormErrors>(NO_FORM_ERRORS);
  // Export refusé : focus sur le filtre en erreur, sinon sur le message (N-2).
  const filtersRef = useRef<HTMLFormElement>(null);
  const exportErrorRef = useRef<HTMLDivElement>(null);
  useErrorFocus(exportErrors, filtersRef, exportErrorRef);

  const load = useCallback(
    () => listActivityLog({ ...filterQuery(filters), page, pageSize: PAGE_SIZE }),
    [filters, page],
  );
  const { state } = useApiData(load);
  const loadErrors =
    state.status === 'error' ? formErrors(state.error, FILTER_FIELDS) : NO_FORM_ERRORS;
  const fieldError = (name: (typeof FILTER_FIELDS)[number]) =>
    loadErrors.fields[name] ?? exportErrors.fields[name];
  const filtered = Boolean(filters.q || filters.since || filters.category);

  const apply = (next: Filters) => {
    setFilters(next);
    setPage(1);
    setExportErrors(NO_FORM_ERRORS);
    replaceLocationSearch({ q: next.q, depuis: next.since, type: next.category });
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    apply({ ...filters, q: draft.q.trim(), since: draft.since });
  };

  const download = async () => {
    setExportErrors(NO_FORM_ERRORS);
    setExporting(true);
    try {
      await exportActivityLog(filterQuery(filters));
    } catch (error) {
      setExportErrors(formErrors(error, FILTER_FIELDS));
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <LogHeader exporting={exporting} onExport={() => void download()} />
      <FormErrorAlert ref={exportErrorRef} errors={exportErrors} title="L'export n'a pas abouti" />
      <form
        ref={filtersRef}
        role="search"
        aria-label="Filtrer le journal"
        noValidate
        onSubmit={submit}
      >
        <TextField
          label="Rechercher"
          name="q"
          type="search"
          hint="Cote, opération, détail, identifiant (ens-0010) ou nom de l'auteur."
          maxLength={100}
          value={draft.q}
          onChange={(event) => setDraft({ ...draft, q: event.target.value })}
          error={fieldError('q')}
        />
        <TextField
          label="Depuis le"
          name="since"
          type="date"
          hint="Opérations à partir de ce jour (minuit, heure de l'établissement)."
          value={draft.since}
          onChange={(event) => setDraft({ ...draft, since: event.target.value })}
          error={fieldError('since')}
        />
        <Button type="submit">Filtrer</Button>{' '}
        {filtered && (
          <Button
            variant="ghost"
            onClick={() => {
              setDraft({ q: '', since: '' });
              apply(NO_FILTERS);
            }}
          >
            Effacer les filtres
          </Button>
        )}
      </form>
      <FilterGroup<ActivityCategory | ''>
        label="Type d'opération"
        options={[
          { value: '', label: 'Toutes' },
          ...CATEGORIES.map((value) => ({ value, label: ACTIVITY_CATEGORY_LABELS[value] })),
        ]}
        value={filters.category}
        onChange={(category) => apply({ ...filters, category })}
      />

      {state.status === 'loading' && <p>Chargement du journal…</p>}
      <FormErrorAlert errors={loadErrors} title="Journal indisponible" />
      {state.status === 'ready' && (
        <>
          <p aria-live="polite">
            {plural(state.data.pagination.totalItems, 'opération', 'opérations')}
          </p>
          <DataTable<ActivityEntry>
            caption="Opérations du journal"
            hideCaption
            columns={[
              { key: 'at', header: 'Date', nowrap: true, render: (row) => formatDateTime(row.at) },
              { key: 'person', header: 'Auteur', render: (row) => authorLabel(row.person) },
              {
                key: 'category',
                header: 'Type',
                render: (row) => ACTIVITY_CATEGORY_LABELS[row.category] ?? row.category,
              },
              { key: 'action', header: 'Opération' },
              { key: 'target', header: 'Objet', render: (row) => row.target ?? EMPTY },
              { key: 'detail', header: 'Détail', render: (row) => row.detail ?? EMPTY },
            ]}
            rows={state.data.data}
            getRowKey={(row) => String(row.id)}
            emptyMessage={
              filtered
                ? 'Aucune opération ne correspond à ces critères. Élargissez la période ou le type.'
                : 'Aucune opération enregistrée.'
            }
          />
          <Pager
            pagination={state.data.pagination}
            label="Pages du journal"
            noun={['opération', 'opérations']}
            onPageChange={setPage}
          />
        </>
      )}
    </>
  );
}
