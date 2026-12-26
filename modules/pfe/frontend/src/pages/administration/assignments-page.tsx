'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Alert,
  Button,
  DataTable,
  FilterGroup,
  PANEL,
  PageHeader,
  ROW,
  Ref,
  TextField,
  keepRefs,
} from '../../ui';
import {
  cancelAssignment,
  exportAssignments,
  listAssignmentChecks,
  listAssignments,
  type AssignmentQuery,
  type AssignmentRow,
  type AssignmentState,
  type Check,
  type Person,
} from '../../api';
import { ChecksTable } from '../../components/checks-table';
import { FormErrorAlert, LoadErrorAlert } from '../../components/error-alert';
import { Pager } from '../../components/pager';
import { NO_FORM_ERRORS, formErrors, type FormErrors } from '../../errors';
import { EMPTY, formatDate, formatNumber, nameLabel, personName, plural } from '../../format';
import { replaceLocationSearch, useLocationSearch } from '../../navigation';
import { useErrorFocus } from '../../submit-focus';
import { useApiData } from '../../use-api-data';
import {
  ASSIGNMENT_CHECK_LABELS,
  ASSIGNMENT_STATE_FILTERS,
  ASSIGNMENT_STATE_LABELS,
  CANCELLATION_BLOCKER_LABELS,
} from './labels';

const PAGE_SIZE = 25;
const REASON_MAX_LENGTH = 500;

/** Champs des filtres, nommés comme les paramètres de `listAssignments` (`query.<nom>`, R42). */
const FILTER_FIELDS = ['q', 'promotionId', 'teacherId'] as const;

interface Filters {
  q: string;
  promotionId: string;
  teacherId: string;
}

const NO_FILTERS: Filters = { q: '', promotionId: '', teacherId: '' };

type StateFilter = AssignmentState | 'all';

const isState = (value: string | null): value is AssignmentState =>
  value === 'assigned' || value === 'pending' || value === 'unassigned';

/** Filtres envoyés à l'API (liste et export), sans les valeurs vides. */
function filterQuery(
  filters: Filters,
  state: StateFilter,
): Omit<AssignmentQuery, 'page' | 'pageSize'> {
  return {
    ...(filters.q ? { q: filters.q } : {}),
    ...(filters.promotionId ? { promotionId: filters.promotionId } : {}),
    ...(filters.teacherId ? { teacherId: filters.teacherId } : {}),
    ...(state !== 'all' ? { state } : {}),
  };
}

/** Nom d'un étudiant dans les libellés et messages : son nom, sinon son identifiant. */
const who = (row: AssignmentRow) => personName(row.student) ?? row.student.id;

/**
 * État des affectations de la campagne (`administration/affectations`) : contrôles, filtres, export
 * PDF ou Excel de l'état filtré, annulation d'une affectation. L'adresse peut porter l'état
 * (`?etat=unassigned`, lien de l'accueil) ; elle n'est connue qu'au navigateur.
 */
export function AdminAssignmentsPage() {
  const search = useLocationSearch();
  const state = search?.get('etat') ?? null;
  return (
    <>
      <PageHeader
        title="État des affectations"
        description="Étudiants de dernière année et leur affectation dans la campagne en cours. Filtrez, puis exportez l'état tel qu'il est affiché."
      />
      {search === null ? (
        <p>Chargement de l’état des affectations…</p>
      ) : (
        <AssignmentsState initialState={isState(state) ? state : 'all'} />
      )}
    </>
  );
}

function AssignmentsState({ initialState }: { initialState: StateFilter }) {
  const [draft, setDraft] = useState<Filters>(NO_FILTERS);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [stateFilter, setStateFilter] = useState<StateFilter>(initialState);
  const [page, setPage] = useState(1);
  const [cancelling, setCancelling] = useState<AssignmentRow | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [exporting, setExporting] = useState<'pdf' | 'xlsx' | null>(null);
  const [exportErrors, setExportErrors] = useState<FormErrors>(NO_FORM_ERRORS);
  // Bouton « Annuler l'affectation » qui a ouvert le panneau : il reprend le focus à sa fermeture.
  const trigger = useRef<HTMLElement | null>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  // Export refusé : focus sur le filtre en erreur, sinon sur le message (N-2).
  const filtersRef = useRef<HTMLFormElement>(null);
  const exportErrorRef = useRef<HTMLDivElement>(null);
  useErrorFocus(exportErrors, filtersRef, exportErrorRef);

  // L'annulation faite, sa ligne n'a plus de bouton : le focus va au message de confirmation.
  useEffect(() => {
    if (done) doneRef.current?.focus();
  }, [done]);

  const load = useCallback(
    () => listAssignments({ ...filterQuery(filters, stateFilter), page, pageSize: PAGE_SIZE }),
    [filters, stateFilter, page],
  );
  const { state, reload } = useApiData(load);
  const loadChecks = useCallback(() => listAssignmentChecks(), []);
  const { state: checks, reload: reloadChecks } = useApiData(loadChecks);

  // VALIDATION_FAILED sur un filtre (`query.q`…) : sous son champ, le reste dans l'Alert (R42).
  const loadErrors =
    state.status === 'error' ? formErrors(state.error, FILTER_FIELDS) : NO_FORM_ERRORS;
  const fieldError = (name: (typeof FILTER_FIELDS)[number]) =>
    loadErrors.fields[name] ?? exportErrors.fields[name];
  const filtered = Boolean(filters.q || filters.promotionId || filters.teacherId);

  const apply = (nextFilters: Filters, nextState: StateFilter) => {
    setFilters(nextFilters);
    setStateFilter(nextState);
    // L'état dans l'adresse, comme le lien de l'accueil (`?etat=unassigned`).
    replaceLocationSearch({ etat: nextState === 'all' ? undefined : nextState });
    setPage(1);
    setDone(null);
    setCancelling(null);
    setExportErrors(NO_FORM_ERRORS);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    apply(
      {
        q: draft.q.trim(),
        promotionId: draft.promotionId.trim(),
        teacherId: draft.teacherId.trim(),
      },
      stateFilter,
    );
  };

  const download = async (format: 'pdf' | 'xlsx') => {
    setExportErrors(NO_FORM_ERRORS);
    setExporting(format);
    try {
      await exportAssignments({ format, ...filterQuery(filters, stateFilter) });
    } catch (error) {
      setExportErrors(formErrors(error, FILTER_FIELDS));
    } finally {
      setExporting(null);
    }
  };

  const onCancelled = (message: string) => {
    setCancelling(null);
    setDone(message);
    reload();
    reloadChecks();
  };

  return (
    <>
      <section>
        <h2>Contrôles des affectations</h2>
        {checks.status === 'loading' && <p>Chargement des contrôles…</p>}
        {checks.status === 'error' && (
          <LoadErrorAlert error={checks.error} title="Contrôles indisponibles" />
        )}
        {checks.status === 'ready' && (
          <ChecksTable
            caption="Contrôles des affectations"
            hideCaption
            checks={checks.data.data}
            labels={ASSIGNMENT_CHECK_LABELS}
            extra={subjectsInCause}
          />
        )}
      </section>

      <section>
        <h2>Étudiants</h2>
        <form
          ref={filtersRef}
          role="search"
          aria-label="Filtrer les étudiants"
          noValidate
          onSubmit={submit}
        >
          <TextField
            label="Étudiant"
            name="q"
            type="search"
            hint="Nom, prénom, début du matricule ou de l'identifiant (etu-…)."
            maxLength={100}
            value={draft.q}
            onChange={(event) => setDraft({ ...draft, q: event.target.value })}
            error={fieldError('q')}
          />
          <TextField
            label="Promotion"
            name="promotionId"
            hint="Identifiant de la promotion, par exemple pro-2026-3cs-ia."
            maxLength={40}
            value={draft.promotionId}
            onChange={(event) => setDraft({ ...draft, promotionId: event.target.value })}
            error={fieldError('promotionId')}
          />
          <TextField
            label="Encadrant"
            name="teacherId"
            hint="Identifiant de l'encadrant, par exemple ens-0007&nbsp;: ses étudiants affectés."
            maxLength={40}
            value={draft.teacherId}
            onChange={(event) => setDraft({ ...draft, teacherId: event.target.value })}
            error={fieldError('teacherId')}
          />
          <Button type="submit">Filtrer</Button>{' '}
          {filtered && (
            <Button
              variant="ghost"
              onClick={() => {
                setDraft(NO_FILTERS);
                apply(NO_FILTERS, stateFilter);
              }}
            >
              Effacer les filtres
            </Button>
          )}
        </form>
        <FilterGroup
          label="Filtrer par état"
          options={ASSIGNMENT_STATE_FILTERS.map(({ state, label }) => ({ value: state, label }))}
          value={stateFilter}
          onChange={(state) => apply(filters, state)}
        />
        <div role="group" aria-label="Exporter l'état affiché" style={ROW}>
          <Button
            variant="secondary"
            size="sm"
            loading={exporting === 'pdf'}
            disabled={exporting !== null}
            onClick={() => void download('pdf')}
          >
            Exporter en PDF
          </Button>
          <Button
            variant="secondary"
            size="sm"
            loading={exporting === 'xlsx'}
            disabled={exporting !== null}
            onClick={() => void download('xlsx')}
          >
            Exporter en Excel
          </Button>
        </div>
        <FormErrorAlert
          ref={exportErrorRef}
          errors={exportErrors}
          title="L'export n'a pas abouti"
        />

        {done && (
          <div ref={doneRef} tabIndex={-1}>
            <Alert tone="success">{done}</Alert>
          </div>
        )}
        {/* Une clé par affectation : passer à un autre étudiant repart d'un formulaire vierge. */}
        {cancelling?.assignment && (
          <CancellationPanel
            key={cancelling.assignment.id}
            row={cancelling}
            onClose={() => {
              setCancelling(null);
              trigger.current?.focus();
            }}
            onCancelled={onCancelled}
          />
        )}

        {state.status === 'loading' && <p>Chargement de l’état des affectations…</p>}
        <FormErrorAlert errors={loadErrors} title="État des affectations indisponible" />
        {state.status === 'ready' && (
          <>
            <p aria-live="polite">
              {plural(state.data.pagination.totalItems, 'étudiant', 'étudiants')}
            </p>
            <AssignmentsTable
              rows={state.data.data}
              filtered={filtered || stateFilter !== 'all'}
              onCancel={(row, button) => {
                trigger.current = button;
                setDone(null);
                setCancelling(row);
              }}
            />
            <Pager
              pagination={state.data.pagination}
              label="Pages de l'état des affectations"
              noun={['étudiant', 'étudiants']}
              onPageChange={setPage}
            />
          </>
        )}
      </section>
    </>
  );
}

interface CheckSubject {
  ref: string;
  title?: string | null;
  supervisor?: Person | null;
}

/** Sujets en cause d'un contrôle en échec (sans candidature, sans affectation), avec l'encadrant. */
function subjectsInCause(check: Check) {
  if (
    check.ok ||
    (check.code !== 'SUBJECTS_WITHOUT_APPLICATION' && check.code !== 'SUBJECTS_WITHOUT_ASSIGNMENT')
  ) {
    return null;
  }
  const subjects = (check.detail as { subjects?: unknown } | null | undefined)?.subjects;
  const items = Array.isArray(subjects)
    ? subjects.filter(
        (item): item is CheckSubject =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as CheckSubject).ref === 'string',
      )
    : [];
  if (items.length === 0) return null;
  return (
    <ul>
      {items.map((item) => (
        <li key={item.ref}>
          <Ref>{item.ref}</Ref> · {item.title ?? 'Sans titre'} ({nameLabel(item.supervisor)})
        </li>
      ))}
    </ul>
  );
}

function subjectCell(row: AssignmentRow): string {
  if (row.assignment) return row.assignment.subjectRef;
  const pending = row.pendingApplications ?? 0;
  return pending > 0
    ? plural(pending, 'candidature en attente', 'candidatures en attente')
    : 'Aucun sujet';
}

function AssignmentsTable({
  rows,
  filtered,
  onCancel,
}: {
  rows: AssignmentRow[];
  filtered: boolean;
  /** `button` : le bouton de la ligne, qui reprendra le focus à la fermeture du panneau. */
  onCancel: (row: AssignmentRow, button: HTMLElement) => void;
}) {
  return (
    <DataTable<AssignmentRow>
      caption="Affectations des étudiants"
      columns={[
        { key: 'student', header: 'Étudiant', render: (row) => nameLabel(row.student) },
        { key: 'id', header: 'Identifiant', nowrap: true, render: (row) => row.student.id },
        {
          key: 'promotion',
          header: 'Promotion',
          nowrap: true,
          render: (row) => row.promotionId ?? EMPTY,
        },
        { key: 'subject', header: 'Sujet', render: subjectCell },
        {
          key: 'supervisor',
          header: 'Encadrant',
          render: (row) => (row.supervisor ? nameLabel(row.supervisor) : EMPTY),
        },
        {
          key: 'assignedAt',
          header: 'Affecté le',
          nowrap: true,
          render: (row) => formatDate(row.assignment?.createdAt),
        },
        {
          key: 'state',
          header: 'État',
          nowrap: true,
          render: (row) => ASSIGNMENT_STATE_LABELS[row.state],
        },
        {
          key: 'action',
          header: 'Action',
          // Annulation impossible (soutenance programmée, pièces déposées) : la raison, pas de bouton.
          render: (row) =>
            row.assignment &&
            (row.cancellationBlocker ? (
              CANCELLATION_BLOCKER_LABELS[row.cancellationBlocker]
            ) : (
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Annuler l'affectation de ${who(row)}`}
                onClick={(event) => onCancel(row, event.currentTarget)}
              >
                Annuler l&apos;affectation
              </Button>
            )),
        },
      ]}
      rows={rows}
      getRowKey={(row) => row.student.id}
      emptyMessage={
        filtered
          ? 'Aucun étudiant ne correspond à ces critères. Élargissez les filtres.'
          : 'Aucun étudiant dans la campagne en cours.'
      }
    />
  );
}

function CancellationPanel({
  row,
  onClose,
  onCancelled,
}: {
  row: AssignmentRow;
  onClose: () => void;
  onCancelled: (message: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FormErrors>(NO_FORM_ERRORS);
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const name = who(row);
  // Envoi refusé : focus sur le motif en erreur, sinon sur le message de l'API (N-2).
  useErrorFocus(errors, form, errorRef);
  const assignment = row.assignment;

  // Ouvert au-dessus du tableau, loin de la ligne : le focus (et l'écran) vont à son titre.
  useEffect(() => {
    heading.current?.focus();
  }, []);

  if (!assignment) return null;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrors(NO_FORM_ERRORS);
    setPending(true);
    try {
      await cancelAssignment(assignment.id, { reason: reason.trim() });
      onCancelled(
        `L'affectation de ${name} au sujet ${assignment.subjectRef} est annulée. L'étudiant et l'encadrant sont prévenus par un avis\u202f; le sujet retrouve une place.`,
      );
    } catch (error) {
      setErrors(formErrors(error, ['reason']));
      setPending(false);
    }
  };

  return (
    <form
      ref={form}
      aria-label={`Annuler l'affectation de ${name}`}
      style={PANEL}
      noValidate
      onSubmit={submit}
    >
      <h3 ref={heading} tabIndex={-1}>
        Annuler l&apos;affectation de {keepRefs(name)}
      </h3>
      <p>
        Possible tant qu&apos;aucune pièce n&apos;est déposée et qu&apos;aucune soutenance
        n&apos;est programmée. L&apos;étudiant et l&apos;encadrant sont prévenus&#x202f;; le sujet{' '}
        <Ref>{assignment.subjectRef}</Ref> retrouve une place.
      </p>
      <FormErrorAlert ref={errorRef} errors={errors} title="L'affectation n'a pas été annulée" />
      <TextField
        multiline
        rows={3}
        label="Motif de l'annulation"
        name="reason"
        required
        hint={`Communiqué à l'étudiant. De 5 à ${formatNumber(REASON_MAX_LENGTH)} caractères.`}
        maxLength={REASON_MAX_LENGTH}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        error={errors.fields.reason}
      />
      <Button type="submit" variant="danger" loading={pending}>
        Confirmer l&apos;annulation
      </Button>{' '}
      <Button variant="ghost" disabled={pending} onClick={onClose}>
        Fermer
      </Button>
    </form>
  );
}
