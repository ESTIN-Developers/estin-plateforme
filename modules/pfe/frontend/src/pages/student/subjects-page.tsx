'use client';

import { useCallback, useId, useState, type FormEvent } from 'react';
import { Button, DataTable, PageHeader, TextField, keepRefs } from '../../ui';
import {
  listCatalogDomains,
  listCatalogSubjects,
  type CatalogQuery,
  type SubjectSummary,
} from '../../api';
import { FormErrorAlert } from '../../components/error-alert';
import { Pager } from '../../components/pager';
import { NO_FORM_ERRORS, formErrors } from '../../errors';
import { EMPTY, placesLabel, plural, teacherLabel } from '../../format';
import { replaceLocationSearch, useLocationSearch } from '../../navigation';
import { OPEN_PLACES, PATHS } from '../../paths';
import { useApiData } from '../../use-api-data';

const PAGE_SIZE = 25;

interface Draft {
  q: string;
  domain: string;
  openOnly: boolean;
}

const EMPTY_DRAFT: Draft = { q: '', domain: '', openOnly: false };

/** Champs du formulaire, nommés comme les paramètres de `listCatalogSubjects` (`query.<nom>`). */
const SEARCH_FIELDS = ['q', 'domain', 'availability'] as const;

function toQuery(draft: Draft, page: number): CatalogQuery {
  return {
    q: draft.q.trim() || undefined,
    domain: draft.domain.trim() || undefined,
    availability: draft.openOnly ? 'open' : undefined,
    page,
    pageSize: PAGE_SIZE,
  };
}

/** Filtres lus dans l'adresse (`?q=`, `?domaine=`, `?places=libres`). */
function draftOf(search: URLSearchParams): Draft {
  return {
    q: search.get('q')?.trim() ?? '',
    domain: search.get('domaine')?.trim() ?? '',
    openOnly: search.get('places') === OPEN_PLACES,
  };
}

/** Filtres écrits dans l'adresse : une recherche rechargée ou partagée garde ses résultats. */
function writeFilters(draft: Draft): void {
  replaceLocationSearch({
    q: draft.q.trim(),
    domaine: draft.domain.trim(),
    places: draft.openOnly ? OPEN_PLACES : undefined,
  });
}

/**
 * Catalogue des sujets validés de la campagne (`etudiant/sujets`), avec recherche et filtres.
 * L'adresse porte les filtres (`?q=`, `?domaine=`, `?places=libres` : lien du nombre de sujets
 * avec une place libre, à l'accueil et dans le menu) ; elle n'est connue qu'au navigateur.
 */
export function StudentSubjectsPage() {
  const search = useLocationSearch();
  return (
    <>
      <PageHeader
        title="Sujets de PFE"
        description="Sujets validés par la scolarité pour la campagne en cours. Les places restantes sont à jour."
      />
      {search === null ? <p>Chargement des sujets…</p> : <Catalog initial={draftOf(search)} />}
    </>
  );
}

function Catalog({ initial }: { initial: Draft }) {
  const [draft, setDraft] = useState<Draft>(initial);
  const [applied, setApplied] = useState<Draft>(initial);
  const [page, setPage] = useState(1);

  const loadCatalog = useCallback(
    () => listCatalogSubjects(toQuery(applied, page)),
    [applied, page],
  );
  const { state } = useApiData(loadCatalog);
  const loadDomains = useCallback(() => listCatalogDomains(), []);
  const { state: domains } = useApiData(loadDomains);
  const domainListId = useId();

  // Une VALIDATION_FAILED sur un filtre (`query.q`…) s'affiche sous son champ, le reste dans l'Alert.
  const loadErrors =
    state.status === 'error' ? formErrors(state.error, SEARCH_FIELDS) : NO_FORM_ERRORS;
  const filtered = Boolean(applied.q.trim() || applied.domain.trim() || applied.openOnly);

  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setApplied(draft);
    setPage(1);
    writeFilters(draft);
  };
  const clear = () => {
    setDraft(EMPTY_DRAFT);
    setApplied(EMPTY_DRAFT);
    setPage(1);
    writeFilters(EMPTY_DRAFT);
  };

  return (
    <>
      <form role="search" aria-label="Rechercher un sujet" onSubmit={search}>
        <TextField
          label="Rechercher"
          name="q"
          type="search"
          hint="Titre, domaine, technologie ou nom de l'encadrant."
          maxLength={100}
          value={draft.q}
          onChange={(event) => setDraft({ ...draft, q: event.target.value })}
          error={loadErrors.fields.q}
        />
        <TextField
          label="Domaine"
          name="domain"
          hint="Domaine exact&#x202f;; laissez vide pour tous les domaines."
          maxLength={80}
          list={domainListId}
          value={draft.domain}
          onChange={(event) => setDraft({ ...draft, domain: event.target.value })}
          error={loadErrors.fields.domain}
        />
        <datalist id={domainListId}>
          {domains.status === 'ready' &&
            domains.data.data.map((domain) => <option key={domain} value={domain} />)}
        </datalist>
        <TextField
          label="Seulement les sujets avec une place libre"
          name="availability"
          type="checkbox"
          checked={draft.openOnly}
          onChange={(event) => setDraft({ ...draft, openOnly: event.target.checked })}
          error={loadErrors.fields.availability}
        />
        <Button type="submit">Rechercher</Button>{' '}
        {filtered && (
          <Button variant="ghost" onClick={clear}>
            Effacer la recherche
          </Button>
        )}
      </form>

      {state.status === 'loading' && <p>Chargement des sujets…</p>}
      <FormErrorAlert errors={loadErrors} title="Catalogue indisponible" />
      {state.status === 'ready' && (
        <>
          <p aria-live="polite">{plural(state.data.pagination.totalItems, 'sujet', 'sujets')}</p>
          <DataTable<SubjectSummary>
            caption="Catalogue des sujets"
            hideCaption
            columns={[
              { key: 'ref', header: 'Cote', nowrap: true },
              {
                key: 'title',
                header: 'Sujet',
                render: (row) => (
                  <a href={PATHS.studentSubject(row.ref)}>{keepRefs(row.title ?? row.ref)}</a>
                ),
              },
              {
                key: 'supervisor',
                header: 'Encadrant',
                render: (row) => teacherLabel(row.supervisor),
              },
              { key: 'domain', header: 'Domaine', render: (row) => row.domain ?? EMPTY },
              { key: 'places', header: 'Places', align: 'right', render: placesLabel },
            ]}
            rows={state.data.data}
            getRowKey={(row) => row.ref}
            emptyMessage={
              filtered
                ? "Aucun sujet ne correspond à ces critères. La recherche porte sur le titre, le domaine, les technologies et l'encadrant."
                : "Aucun sujet n'est publié pour l'instant. Les sujets validés par la scolarité apparaîtront ici à leur publication."
            }
          />
          <Pager
            pagination={state.data.pagination}
            label="Pages du catalogue"
            noun={['sujet', 'sujets']}
            onPageChange={setPage}
          />
        </>
      )}
    </>
  );
}
