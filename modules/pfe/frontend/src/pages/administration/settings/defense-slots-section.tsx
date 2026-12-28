'use client';

import { useCallback, useRef, useState, type FormEvent } from 'react';
import { Alert, Button, DataTable, TextField } from '../../../ui';
import {
  createDefenseSlot,
  deleteDefenseSlot,
  listDefenseSlots,
  type DefenseDay,
  type DefenseSlot,
} from '../../../api';
import { FormErrorAlert, LoadErrorAlert } from '../../../components/error-alert';
import { NO_FORM_ERRORS, formErrors, type FormErrors } from '../../../errors';
import { EMPTY, formatDate, formatNumber, isoDay, plural } from '../../../format';
import { useErrorFocus, useFocusWhen } from '../../../submit-focus';
import { useApiData } from '../../../use-api-data';

/** « du 15/06/2027 de 08:30 à 12:00 » */
const slotText = (slot: { date: string; start: string; end: string }) =>
  `du ${formatDate(slot.date)} de ${slot.start} à ${slot.end}`;

/** « 2 sur 3 » : créneaux libres parmi les départs possibles du jour. */
function freeSlots(day: DefenseDay): string {
  const slots = day.freeTimeSlots ?? [];
  if (slots.length === 0) return EMPTY;
  return `${formatNumber(slots.filter((slot) => slot.free).length)} sur ${formatNumber(slots.length)}`;
}

/**
 * Plages horaires de soutenance de la campagne en cours : jours, plages et créneaux libres ;
 * ouverture d'une plage ; suppression d'une plage sans soutenance (après confirmation).
 */
export function DefenseSlotsSection() {
  const load = useCallback(() => listDefenseSlots(), []);
  const { state, reload } = useApiData(load);
  const [removing, setRemoving] = useState<DefenseSlot | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // Plage ouverte ou supprimée : focus sur la confirmation (N-2).
  const doneRef = useRef<HTMLDivElement>(null);
  useFocusWhen(done, doneRef);

  const changed = (message: string) => {
    setRemoving(null);
    setDone(message);
    reload();
  };

  return (
    <section id="plages">
      <h2>Plages de soutenance</h2>
      <p>
        Les créneaux commencent toutes les 30 minutes dans les plages ouvertes, selon la durée des
        soutenances de la campagne. Un créneau est libre si une salle ouverte aux soutenances
        l&apos;est.
      </p>
      {done && (
        <Alert tone="success" ref={doneRef}>
          {done}
        </Alert>
      )}
      {removing && (
        <SlotRemoval
          key={removing.id}
          slot={removing}
          onCancel={() => setRemoving(null)}
          onRemoved={changed}
        />
      )}
      {state.status === 'loading' && <p>Chargement des plages…</p>}
      {state.status === 'error' && (
        <LoadErrorAlert error={state.error} title="Plages indisponibles" />
      )}
      {state.status === 'ready' && (
        <DataTable<DefenseDay>
          caption="Jours de soutenance"
          columns={[
            { key: 'date', header: 'Jour', nowrap: true, render: (row) => formatDate(row.date) },
            {
              key: 'slots',
              header: 'Plages',
              render: (row) => (
                <ul>
                  {row.slots.map((slot) => (
                    <li key={slot.id}>
                      {slot.start} – {slot.end} ·{' '}
                      {plural(slot.defenseCount ?? 0, 'soutenance', 'soutenances')}{' '}
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Supprimer la plage ${slotText(slot)}`}
                        onClick={() => {
                          setDone(null);
                          setRemoving(slot);
                        }}
                      >
                        Supprimer
                      </Button>
                    </li>
                  ))}
                </ul>
              ),
            },
            { key: 'free', header: 'Créneaux libres', align: 'right', render: freeSlots },
          ]}
          rows={state.data.data}
          getRowKey={(row) => row.date}
          emptyMessage="Aucune plage de soutenances ouverte pour l'instant."
        />
      )}
      <SlotForm
        onStart={() => setDone(null)}
        onCreated={(slot) => changed(`La plage ${slotText(slot)} est ouverte.`)}
      />
    </section>
  );
}

function SlotRemoval({
  slot,
  onCancel,
  onRemoved,
}: {
  slot: DefenseSlot;
  onCancel: () => void;
  onRemoved: (message: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FormErrors | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  useErrorFocus(errors, null, errorRef);

  const remove = async () => {
    setErrors(null);
    setPending(true);
    try {
      await deleteDefenseSlot(slot.id);
      onRemoved(`La plage ${slotText(slot)} est supprimée.`);
    } catch (error) {
      setErrors(formErrors(error));
      setPending(false);
    }
  };

  return (
    <>
      {errors && (
        <FormErrorAlert ref={errorRef} errors={errors} title="La plage n'a pas été supprimée" />
      )}
      <Alert tone="warning" title={`Supprimer la plage ${slotText(slot)}\u202f?`}>
        <p>
          Ses créneaux ne seront plus proposés. Une plage où une soutenance est programmée ne peut
          pas être supprimée.
        </p>
        <Button variant="danger" loading={pending} onClick={() => void remove()}>
          Confirmer la suppression
        </Button>{' '}
        <Button variant="ghost" disabled={pending} onClick={onCancel}>
          Annuler
        </Button>
      </Alert>
    </>
  );
}

function SlotForm({
  onStart,
  onCreated,
}: {
  onStart: () => void;
  onCreated: (slot: DefenseSlot) => void;
}) {
  const [values, setValues] = useState({ date: '', start: '08:30', end: '12:30' });
  // Aujourd'hui, jour de l'établissement : l'API refuse une plage passée (`date`, NOT_IN_PAST).
  const [today] = useState(() => isoDay(new Date().toISOString()));
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FormErrors>(NO_FORM_ERRORS);
  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  useErrorFocus(errors, formRef, errorRef);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onStart();
    setErrors(NO_FORM_ERRORS);
    setPending(true);
    try {
      onCreated(await createDefenseSlot(values));
    } catch (error) {
      setErrors(formErrors(error, ['date', 'start', 'end']));
    } finally {
      setPending(false);
    }
  };

  return (
    <form ref={formRef} aria-label="Ouvrir une plage" noValidate onSubmit={submit}>
      <h3>Ouvrir une plage</h3>
      <FormErrorAlert ref={errorRef} errors={errors} title="La plage n'a pas été ouverte" />
      <TextField
        label="Jour"
        name="date"
        type="date"
        required
        min={today}
        hint="Aujourd'hui ou un jour à venir."
        value={values.date}
        onChange={(event) => setValues({ ...values, date: event.target.value })}
        error={errors.fields.date}
      />
      <TextField
        label="De"
        name="start"
        type="time"
        step={1800}
        required
        hint="Heure de l'établissement."
        value={values.start}
        onChange={(event) => setValues({ ...values, start: event.target.value })}
        error={errors.fields.start}
      />
      <TextField
        label="À"
        name="end"
        type="time"
        step={1800}
        required
        value={values.end}
        onChange={(event) => setValues({ ...values, end: event.target.value })}
        error={errors.fields.end}
      />
      <Button type="submit" variant="secondary" loading={pending}>
        Ajouter la plage
      </Button>
    </form>
  );
}
