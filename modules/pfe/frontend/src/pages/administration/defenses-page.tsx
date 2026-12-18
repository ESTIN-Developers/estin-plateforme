'use client';

import { useCallback, useRef, useState, type FormEvent } from 'react';
import { Alert, Button, DataTable, FilterGroup, PageHeader, TextField } from '../../ui';
import { listDefenseSlots, listDefenses, type Defense } from '../../api';
import { hoursLabel, juryLabel } from '../../components/defense-details';
import { FormErrorAlert } from '../../components/error-alert';
import { OpenDefenseForm } from '../../components/open-defense-form';
import { NO_FORM_ERRORS, formErrors } from '../../errors';
import { DEFENSE_STATUS_LABELS, EMPTY, formatDate, nameLabel, plural } from '../../format';
import { useLocationSearch } from '../../navigation';
import { PATHS } from '../../paths';
import { optional } from '../../settle';
import { useFocusWhen } from '../../submit-focus';
import { useApiData } from '../../use-api-data';

/** Champ du jour, nommé comme le paramètre de `listDefenses` (`query.date`, R42). */
const DAY_FIELDS = ['date'] as const;

/**
 * Planning des soutenances d'un jour (`administration/soutenances`), par défaut le prochain jour de
 * soutenances. L'adresse peut porter le jour (`?date=`) et la confirmation d'une annulation
 * (`?annulee=<cote>`) ; elle n'est connue qu'au navigateur. Une soutenance d'une campagne
 * précédente (rapport, archivage) s'ouvre par sa cote.
 */
export function AdminDefensesPage() {
  const search = useLocationSearch();
  return (
    <>
      <PageHeader
        title="Soutenances par jour"
        description="Soutenances d'un jour, par heure de début. Les dossiers complets se programment depuis le suivi des dossiers."
        actions={
          <a href={PATHS.adminProjects({ filter: 'complete' })}>Programmer une soutenance</a>
        }
      />
      {search === null ? (
        <p>Chargement du planning…</p>
      ) : (
        <Planning
          initialDate={search.get('date')?.trim() ?? ''}
          cancelled={search.get('annulee')?.trim() || null}
        />
      )}
      <OpenDefenseForm pathOf={(ref) => PATHS.adminDefense(ref)}>
        Pour une soutenance d&apos;une campagne précédente (rapport à déposer, dossier à
        archiver)&nbsp;: sa cote figure dans le journal des opérations et dans l&apos;avis de
        programmation.
      </OpenDefenseForm>
    </>
  );
}

function Planning({ initialDate, cancelled }: { initialDate: string; cancelled: string | null }) {
  const [draft, setDraft] = useState(initialDate);
  const [date, setDate] = useState(initialDate);
  const [notice, setNotice] = useState(cancelled);
  // Arrivée après une annulation réussie : le focus va à la confirmation (N-2).
  const noticeRef = useRef<HTMLDivElement>(null);
  useFocusWhen(notice, noticeRef);

  const load = useCallback(() => listDefenses(date ? { date } : {}), [date]);
  const { state } = useApiData(load);
  const loadDays = useCallback(() => optional(listDefenseSlots()), []);
  const { state: days } = useApiData(loadDays);
  const loadErrors =
    state.status === 'error' ? formErrors(state.error, DAY_FIELDS) : NO_FORM_ERRORS;
  const shownDate = state.status === 'ready' ? state.data.date : null;

  const show = (next: string) => {
    setDraft(next);
    setDate(next);
    setNotice(null);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    show(draft.trim());
  };

  const openDays = days.status === 'ready' ? (days.data?.data ?? []) : [];

  return (
    <>
      {notice && (
        <Alert tone="success" title="Soutenance annulée" ref={noticeRef}>
          La soutenance {notice} est annulée. L&apos;étudiant et les membres du jury sont prévenus
          par un avis&#x202f;; le dossier peut être programmé de nouveau.
        </Alert>
      )}
      <form aria-label="Choisir le jour" noValidate onSubmit={submit}>
        <TextField
          label="Jour"
          name="date"
          type="date"
          hint="Sans jour choisi&nbsp;: le prochain jour de soutenances."
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          error={loadErrors.fields.date}
        />
        <Button type="submit" variant="secondary">
          Afficher
        </Button>
      </form>
      {openDays.length > 0 && (
        <FilterGroup
          look="tabs"
          label="Dates des soutenances"
          options={openDays.map((day) => ({ value: day.date, label: formatDate(day.date) }))}
          value={shownDate ?? ''}
          onChange={show}
        />
      )}

      {state.status === 'loading' && <p>Chargement du planning…</p>}
      <FormErrorAlert errors={loadErrors} title="Planning indisponible" />
      {state.status === 'ready' && (
        <>
          <h2>
            {state.data.date
              ? `Soutenances du ${formatDate(state.data.date)}`
              : 'Aucun jour de soutenances'}
          </h2>
          <p aria-live="polite">
            {plural(state.data.defenses.length, 'soutenance', 'soutenances')}
          </p>
          <DataTable<Defense>
            caption={
              state.data.date ? `Soutenances du ${formatDate(state.data.date)}` : 'Soutenances'
            }
            hideCaption
            columns={[
              { key: 'hours', header: 'Horaire', nowrap: true, render: hoursLabel },
              { key: 'room', header: 'Salle', render: (row) => row.room.label ?? row.room.id },
              {
                key: 'student',
                header: 'Étudiant',
                render: (row) => nameLabel(row.student),
              },
              {
                key: 'subject',
                header: 'Sujet',
                nowrap: true,
                render: (row) => row.subject?.ref ?? EMPTY,
              },
              { key: 'jury', header: 'Jury', render: juryLabel },
              { key: 'status', header: 'État', render: (row) => DEFENSE_STATUS_LABELS[row.status] },
              {
                key: 'action',
                header: 'Action',
                render: (row) => (
                  <a
                    href={PATHS.adminDefense(row.ref)}
                    aria-label={`Ouvrir la soutenance ${row.ref}`}
                  >
                    Ouvrir
                  </a>
                ),
              },
            ]}
            rows={state.data.defenses}
            getRowKey={(row) => row.ref}
            emptyMessage="Aucune soutenance ce jour-là. Les dossiers complets attendent une date&#x202f;; les plages horaires s'ouvrent dans les paramètres."
          />
        </>
      )}
    </>
  );
}
