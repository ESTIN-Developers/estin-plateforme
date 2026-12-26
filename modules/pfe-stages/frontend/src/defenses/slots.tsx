'use client';

import { useState } from 'react';
import { Alert, Button, DataTable, TextField, apiSend } from '@estin/shell-ui';
import { useActiveRooms } from '../lib/directory';
import { formatDate, formatDayLong, formatTime, formatTimeRange, toInstant } from '../lib/format';
import { apiPath, pagePath } from '../lib/paths';
import type { Session } from '../lib/session';
import { useApi, type List } from '../lib/use-api';
import { useNames, type Room } from '../lib/use-names';
import { useSubmit } from '../lib/use-submit';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { Form } from '../ui/form';
import { Loaded } from '../ui/page-states';
import { Select } from '../ui/select';
import styles from '../ui/ui.module.css';
import { useNotice } from '../ui/use-notice';
import type { DefenseSlot } from './types';

/** Instant à l'heure d'Alger, vide tant que la saisie est incomplète : l'API le signale. */
const instant = (date: string, time: string) => (date && time ? toInstant(date, time) : '');

function SlotForm({ rooms, onCreated }: { rooms: Room[]; onCreated: () => void }) {
  const [roomId, setRoomId] = useState('');
  const [date, setDate] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const { notice, announce, clearNotice } = useNotice();
  const submission = useSubmit();
  const startError = submission.fieldError('startsAt');

  const send = () => {
    clearNotice();
    void submission.run(
      () =>
        apiSend('POST', apiPath('/defense-slots'), {
          roomId,
          startsAt: instant(date, start),
          endsAt: instant(date, end),
        }),
      () => {
        // La salle et la date restent, pour ouvrir la plage suivante.
        setStart('');
        setEnd('');
        announce('Plage ouverte.');
        onCreated();
      },
    );
  };

  return (
    <div className={styles.section}>
      {notice}
      <Form submission={submission} onSubmit={send}>
        <div className={styles.filters}>
          <Select
            label="Salle"
            name="roomId"
            required
            value={roomId}
            onChange={(event) => setRoomId(event.target.value)}
            error={submission.fieldError('roomId')}
            options={[
              { value: '', label: 'Choisir une salle' },
              ...rooms.map((room) => ({ value: room.id, label: room.label })),
            ]}
          />
          <TextField
            label="Date"
            name="date"
            type="date"
            required
            value={date}
            onChange={(event) => setDate(event.target.value)}
            error={date ? undefined : startError}
          />
          <TextField
            label="Début"
            name="startsAt"
            type="time"
            required
            value={start}
            onChange={(event) => setStart(event.target.value)}
            error={date ? startError : undefined}
          />
          <TextField
            label="Fin"
            name="endsAt"
            type="time"
            required
            value={end}
            onChange={(event) => setEnd(event.target.value)}
            error={submission.fieldError('endsAt')}
          />
        </div>
        {submission.error && submission.error.code !== 'VALIDATION_FAILED' && (
          <Alert tone="error">{submission.error.message}</Alert>
        )}
        <Button type="submit" loading={submission.pending}>
          Ouvrir la plage
        </Button>
      </Form>
    </div>
  );
}

function SlotTable({
  session,
  slots,
  onDeleted,
}: {
  session: Session;
  slots: DefenseSlot[];
  onDeleted: () => void;
}) {
  const name = useNames(
    session,
    slots.map((slot) => slot.roomId),
  );
  const [doomed, setDoomed] = useState<DefenseSlot>();
  const { notice, announce } = useNotice();
  const removal = useSubmit();
  const describe = (slot: DefenseSlot) =>
    `${formatDate(slot.startsAt)} à ${formatTime(slot.startsAt)}, ${name(slot.roomId)}`;

  return (
    <>
      {notice}
      <DataTable
        caption="Plages à venir"
        rows={slots}
        getRowKey={(slot) => slot.id}
        emptyMessage="Aucune plage à venir. Ouvrez-en une pour programmer des soutenances."
        columns={[
          { key: 'date', header: 'Date', render: (slot) => formatDayLong(slot.startsAt) },
          {
            key: 'time',
            header: 'Heure',
            render: (slot) => formatTimeRange(slot.startsAt, slot.endsAt),
          },
          { key: 'roomId', header: 'Salle', render: (slot) => name(slot.roomId) },
          {
            key: 'defenseId',
            header: 'État',
            render: (slot) =>
              slot.defenseId ? (
                <a href={pagePath(`/soutenances/${slot.defenseId}`)}>Occupée : voir</a>
              ) : (
                'Libre'
              ),
          },
          {
            key: 'remove',
            header: 'Action',
            render: (slot) =>
              !slot.defenseId && (
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`Supprimer la plage du ${describe(slot)}`}
                  onClick={() => setDoomed(slot)}
                >
                  Supprimer
                </Button>
              ),
          },
        ]}
      />
      <ConfirmDialog
        open={doomed !== undefined}
        title="Supprimer cette plage ?"
        confirmLabel="Supprimer"
        danger
        submission={removal}
        onConfirm={() =>
          doomed &&
          void removal.run(
            () => apiSend('DELETE', apiPath(`/defense-slots/${doomed.id}`)),
            () => {
              setDoomed(undefined);
              announce('Plage supprimée.');
              onDeleted();
            },
          )
        }
        onClose={() => setDoomed(undefined)}
      >
        <p>{doomed && `${describe(doomed)}. Aucune soutenance ne l’occupe.`}</p>
      </ConfirmDialog>
    </>
  );
}

/** Plages des salles où les soutenances se tiennent. */
export function SlotSection({ session }: { session: Session }) {
  const slots = useApi<List<DefenseSlot>>(apiPath('/defense-slots'));
  const rooms = useActiveRooms();
  return (
    <section className={styles.section}>
      <h2>Plages de soutenance</h2>
      <p className={styles.muted}>Les heures sont celles d’Alger.</p>
      <Loaded resource={rooms}>{(all) => <SlotForm rooms={all} onCreated={slots.reload} />}</Loaded>
      <Loaded resource={slots}>
        {({ items }) => <SlotTable session={session} slots={items} onDeleted={slots.reload} />}
      </Loaded>
    </section>
  );
}
