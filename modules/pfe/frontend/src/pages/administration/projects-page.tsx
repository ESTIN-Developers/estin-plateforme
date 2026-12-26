'use client';

import { useCallback, useRef, useState, type FormEvent } from 'react';
import { Alert, Button, DataTable, FilterGroup, PageHeader, Ref, TextField } from '../../ui';
import {
  listProjects,
  sendProjectReminder,
  type ProjectFilter,
  type ProjectSummary,
} from '../../api';
import { FormErrorAlert } from '../../components/error-alert';
import { Pager } from '../../components/pager';
import { NO_FORM_ERRORS, formErrors, type FormErrors } from '../../errors';
import { EMPTY, nameLabel, personName, plural } from '../../format';
import { replaceLocationSearch, useLocationSearch } from '../../navigation';
import { PATHS } from '../../paths';
import { useErrorFocus, useFocusWhen } from '../../submit-focus';
import { useApiData } from '../../use-api-data';
import { PROJECT_FILTERS } from './labels';
import { missingLabel, reminderMessage } from './reminder';

const PAGE_SIZE = 25;

/** Champ de la recherche, nommé comme le paramètre de `listProjects` (`query.q`, R42). */
const SEARCH_FIELDS = ['q'] as const;

const isFilter = (value: string | null): value is ProjectFilter =>
  PROJECT_FILTERS.some((item) => item.filter === value);

/** Nom d'un étudiant dans les libellés et messages : son nom, sinon son identifiant. */
const who = (project: ProjectSummary) => personName(project.student) ?? project.student.id;

/**
 * Suivi des dossiers de la campagne (`administration/dossiers`) : pièces déposées, programmation
 * des dossiers complets, rappel des pièces manquantes. L'adresse porte le filtre (`?filtre=complete`,
 * lien de l'accueil) et la recherche (`?q=`) ; elle n'est connue qu'au navigateur.
 */
export function AdminProjectsPage() {
  const search = useLocationSearch();
  const filter = search?.get('filtre') ?? null;
  return (
    <>
      <PageHeader
        title="Suivi des dossiers"
        description="Trois pièces obligatoires avant de programmer une soutenance&nbsp;: autorisation de l'encadrant, mémoire final, rapport de plagiat."
      />
      {search === null ? (
        <p>Chargement des dossiers…</p>
      ) : (
        <ProjectsList
          initialFilter={isFilter(filter) ? filter : 'all'}
          initialQuery={search.get('q')?.trim() ?? ''}
        />
      )}
    </>
  );
}

/** Filtre et recherche écrits dans l'adresse (`?filtre=`, `?q=`), comme le lien de l'accueil. */
const writeFilters = (filter: ProjectFilter, q: string) =>
  replaceLocationSearch({ filtre: filter === 'all' ? undefined : filter, q });

function ProjectsList({
  initialFilter,
  initialQuery,
}: {
  initialFilter: ProjectFilter;
  initialQuery: string;
}) {
  const [draft, setDraft] = useState(initialQuery);
  const [q, setQ] = useState(initialQuery);
  const [filter, setFilter] = useState<ProjectFilter>(initialFilter);
  const [page, setPage] = useState(1);
  const [reminding, setReminding] = useState<number | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [reminderErrors, setReminderErrors] = useState<FormErrors | null>(null);
  // Rappel envoyé ou refusé : focus sur le message, en tête de la liste (N-2).
  const sentRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  useFocusWhen(sent, sentRef);
  useErrorFocus(reminderErrors, null, errorRef);

  const load = useCallback(
    () =>
      listProjects({
        ...(filter !== 'all' ? { filter } : {}),
        ...(q ? { q } : {}),
        page,
        pageSize: PAGE_SIZE,
      }),
    [filter, q, page],
  );
  const { state } = useApiData(load);
  const loadErrors =
    state.status === 'error' ? formErrors(state.error, SEARCH_FIELDS) : NO_FORM_ERRORS;

  const clearMessages = () => {
    setSent(null);
    setReminderErrors(null);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setQ(draft.trim());
    setPage(1);
    clearMessages();
    writeFilters(filter, draft.trim());
  };

  const remind = async (project: ProjectSummary) => {
    clearMessages();
    setReminding(project.id);
    try {
      const { recipients } = await sendProjectReminder(project.id);
      setSent(reminderMessage(recipients, project));
    } catch (error) {
      setReminderErrors(formErrors(error));
    } finally {
      setReminding(null);
    }
  };

  return (
    <>
      <form role="search" aria-label="Recherche dans les dossiers" noValidate onSubmit={submit}>
        <TextField
          label="Rechercher"
          name="q"
          type="search"
          hint="Nom, début du matricule ou de l'identifiant de l'étudiant, ou cote du sujet."
          maxLength={100}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          error={loadErrors.fields.q}
        />
        <Button type="submit" variant="secondary">
          Rechercher
        </Button>
      </form>
      <FilterGroup
        label="Filtrer les dossiers"
        options={PROJECT_FILTERS.map((item) => ({ value: item.filter, label: item.label }))}
        value={filter}
        onChange={(next) => {
          setFilter(next);
          setPage(1);
          clearMessages();
          writeFilters(next, q);
        }}
      />

      {sent && (
        <Alert tone="success" ref={sentRef}>
          {sent}
        </Alert>
      )}
      {reminderErrors && (
        <FormErrorAlert
          ref={errorRef}
          errors={reminderErrors}
          title="Le rappel n'a pas été envoyé"
        />
      )}

      {state.status === 'loading' && <p>Chargement des dossiers…</p>}
      <FormErrorAlert errors={loadErrors} title="Dossiers indisponibles" />
      {state.status === 'ready' && (
        <>
          <p aria-live="polite">
            {plural(state.data.pagination.totalItems, 'dossier', 'dossiers')}
          </p>
          <DataTable<ProjectSummary>
            caption="Dossiers"
            columns={[
              { key: 'student', header: 'Étudiant', render: (row) => nameLabel(row.student) },
              { key: 'id', header: 'Identifiant', nowrap: true, render: (row) => row.student.id },
              { key: 'subject', header: 'Sujet', nowrap: true, render: (row) => row.subject.ref },
              {
                key: 'supervisor',
                header: 'Encadrant',
                render: (row) => nameLabel(row.supervisor),
              },
              {
                key: 'documents',
                header: 'Pièces',
                render: (row) => (row.complete ? 'Complet' : `Manque\u00a0: ${missingLabel(row)}`),
              },
              {
                key: 'defense',
                header: 'Soutenance',
                nowrap: true,
                render: (row) =>
                  row.defenseRef ? (
                    <a href={PATHS.adminDefense(row.defenseRef)}>
                      <Ref>{row.defenseRef}</Ref>
                    </a>
                  ) : (
                    EMPTY
                  ),
              },
              {
                key: 'action',
                header: 'Action',
                render: (row) =>
                  row.defenseRef ? null : row.complete ? (
                    <a
                      href={PATHS.adminSchedule(row.id)}
                      aria-label={`Programmer la soutenance de ${who(row)}`}
                    >
                      Programmer
                    </a>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={reminding === row.id}
                      disabled={reminding !== null}
                      aria-label={`Envoyer un rappel pour le dossier de ${who(row)}`}
                      onClick={() => void remind(row)}
                    >
                      Envoyer un rappel
                    </Button>
                  ),
              },
            ]}
            rows={state.data.data}
            getRowKey={(row) => String(row.id)}
            emptyMessage={
              filter === 'all' && !q
                ? "Aucun dossier ouvert. Un dossier s'ouvre quand un étudiant est affecté à un sujet."
                : 'Aucun dossier ne correspond. Changez de filtre ou effacez la recherche.'
            }
          />
          <Pager
            pagination={state.data.pagination}
            label="Pages des dossiers"
            noun={['dossier', 'dossiers']}
            onPageChange={setPage}
          />
        </>
      )}
    </>
  );
}
