'use client';

import { useCallback, useRef, useState, type FormEvent } from 'react';
import { Alert, Button, DataTable, TextField } from '../../../ui';
import { listRoomsAvailability, setRoomAvailability, type RoomAvailability } from '../../../api';
import { FormErrorAlert, LoadErrorAlert } from '../../../components/error-alert';
import { NO_FORM_ERRORS, referentialFormErrors, type FormErrors } from '../../../errors';
import { EMPTY, formatNumber } from '../../../format';
import { useErrorFocus, useFocusWhen } from '../../../submit-focus';
import { useApiData } from '../../../use-api-data';

/** Équipement et remarque : 200 caractères au plus (contrat). */
const TEXT_MAX_LENGTH = 200;

/** Libellé de la salle (référentiel), sinon son identifiant. */
const roomName = (room: RoomAvailability) => room.label ?? room.roomId;

/**
 * Salles du référentiel (P2) et leur ouverture aux soutenances : une salle fermée n'est plus
 * proposée pour une soutenance. Le libellé et la capacité viennent du référentiel ; l'équipement et
 * la remarque sont propres au module.
 */
export function RoomsSection() {
  const load = useCallback(() => listRoomsAvailability(), []);
  const { state, reload } = useApiData(load);
  const [editing, setEditing] = useState<RoomAvailability | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // Salle enregistrée : le formulaire se ferme, focus sur la confirmation (N-2).
  const doneRef = useRef<HTMLDivElement>(null);
  useFocusWhen(done, doneRef);

  return (
    <section id="salles">
      <h2>Salles</h2>
      <p>
        Salles en service du référentiel de l&apos;école. Une salle fermée n&apos;est plus proposée
        pour une soutenance&#x202f;; les soutenances déjà programmées ne changent pas.
      </p>
      {done && (
        <Alert tone="success" ref={doneRef}>
          {done}
        </Alert>
      )}
      {/* Une clé par salle : passer à une autre salle repart de ses valeurs, jamais des saisies
          faites pour la précédente. */}
      {editing && (
        <RoomForm
          key={editing.roomId}
          room={editing}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            setDone(message);
            reload();
          }}
        />
      )}
      {state.status === 'loading' && <p>Chargement des salles…</p>}
      {state.status === 'error' && (
        <LoadErrorAlert error={state.error} title="Salles indisponibles" />
      )}
      {state.status === 'ready' && (
        <DataTable<RoomAvailability>
          caption="Salles ouvertes aux soutenances"
          columns={[
            { key: 'label', header: 'Salle', render: (row) => row.label ?? EMPTY },
            { key: 'roomId', header: 'Identifiant', nowrap: true },
            {
              key: 'capacity',
              header: 'Places',
              align: 'right',
              render: (row) => (row.capacity ? formatNumber(row.capacity) : EMPTY),
            },
            {
              key: 'available',
              header: 'Ouverte',
              render: (row) => (row.available ? 'Oui' : 'Non'),
            },
            { key: 'equipment', header: 'Équipement', render: (row) => row.equipment ?? EMPTY },
            { key: 'remark', header: 'Remarque', render: (row) => row.remark ?? EMPTY },
            {
              key: 'action',
              header: 'Action',
              render: (row) => (
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`Modifier ${roomName(row)}`}
                  onClick={() => {
                    setDone(null);
                    setEditing(row);
                  }}
                >
                  Modifier
                </Button>
              ),
            },
          ]}
          rows={state.data.data}
          getRowKey={(row) => row.roomId}
          emptyMessage="Aucune salle&nbsp;: le référentiel ne répond pas et aucune salle n'est déclarée."
        />
      )}
    </section>
  );
}

function RoomForm({
  room,
  onClose,
  onSaved,
}: {
  room: RoomAvailability;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [available, setAvailable] = useState(room.available);
  const [equipment, setEquipment] = useState(room.equipment ?? '');
  const [remark, setRemark] = useState(room.remark ?? '');
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FormErrors>(NO_FORM_ERRORS);
  const name = roomName(room);
  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  useErrorFocus(errors, formRef, errorRef);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrors(NO_FORM_ERRORS);
    setPending(true);
    try {
      const text = { equipment: equipment.trim(), remark: remark.trim() };
      await setRoomAvailability(room.roomId, {
        available,
        ...(text.equipment ? { equipment: text.equipment } : {}),
        ...(text.remark ? { remark: text.remark } : {}),
      });
      onSaved(`${name} est ${available ? 'ouverte' : 'fermée'} aux soutenances.`);
    } catch (error) {
      setErrors(referentialFormErrors(error, ['available', 'equipment', 'remark']));
      setPending(false);
    }
  };

  return (
    <form ref={formRef} aria-label={`Disponibilité de ${name}`} noValidate onSubmit={submit}>
      <h3>{name}</h3>
      <FormErrorAlert ref={errorRef} errors={errors} title="La salle n'a pas été enregistrée" />
      <TextField
        label="Ouverte aux soutenances"
        name="available"
        type="checkbox"
        checked={available}
        onChange={(event) => setAvailable(event.target.checked)}
        error={errors.fields.available}
      />
      <TextField
        label="Équipement"
        name="equipment"
        hint={`Facultatif. Par exemple\u00a0: vidéoprojecteur, tableau blanc. ${formatNumber(TEXT_MAX_LENGTH)} caractères au maximum.`}
        maxLength={TEXT_MAX_LENGTH}
        value={equipment}
        onChange={(event) => setEquipment(event.target.value)}
        error={errors.fields.equipment}
      />
      <TextField
        multiline
        rows={2}
        label="Remarque"
        name="remark"
        hint={`Facultatif. Par exemple\u00a0: en travaux jusqu'au 30 juin. ${formatNumber(TEXT_MAX_LENGTH)} caractères au maximum.`}
        maxLength={TEXT_MAX_LENGTH}
        value={remark}
        onChange={(event) => setRemark(event.target.value)}
        error={errors.fields.remark}
      />
      <Button type="submit" variant="secondary" loading={pending}>
        Enregistrer la salle
      </Button>{' '}
      <Button variant="ghost" disabled={pending} onClick={onClose}>
        Fermer
      </Button>
    </form>
  );
}
