'use client';

import { useState } from 'react';
import { Button, apiSend } from '@estin/shell-ui';
import { useActiveTeachers } from '../lib/directory';
import { apiPath, pagePath } from '../lib/paths';
import type { Session } from '../lib/session';
import { useApi, type List } from '../lib/use-api';
import { personName, useNames, type Person } from '../lib/use-names';
import { useSubmit } from '../lib/use-submit';
import type { PfeFile } from '../files/types';
import { Form } from '../ui/form';
import { Loaded } from '../ui/page-states';
import { Select } from '../ui/select';
import styles from '../ui/ui.module.css';
import { slotTime } from './labels';
import { SchedulingError } from './scheduling-error';
import type { Defense, DefenseSlot, Examiner } from './types';

interface Props {
  session: Session;
  file: PfeFile;
  /** Soutenance à déplacer ; absente pour une première programmation. */
  current?: Defense;
  onSaved: (defense: Defense) => void;
}

const examinerOf = (defense: Defense | undefined, role: Examiner['role']) =>
  defense?.examiners.find((examiner) => examiner.role === role)?.teacherId;

function Fields({
  session,
  file,
  current,
  onSaved,
  slots,
  teachers,
}: Props & { slots: DefenseSlot[]; teachers: Person[] }) {
  const [openedAt] = useState(Date.now);
  // La liste ne donne que les plages libres ; l'actuelle reste proposée, même commencée.
  const offered = [
    ...(current ? [current.slot] : []),
    ...slots.filter((slot) => Date.parse(slot.startsAt) > openedAt),
  ].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const eligible = teachers
    .filter((teacher) => teacher.id !== file.supervisorId)
    .sort((a, b) => a.lastName.localeCompare(b.lastName, 'fr'));
  const initial = (role: Examiner['role']) =>
    eligible.find((teacher) => teacher.id === examinerOf(current, role))?.id ?? '';
  const name = useNames(session, [file.supervisorId, ...offered.map((slot) => slot.roomId)]);
  const [slotId, setSlotId] = useState(current?.slot.id ?? '');
  const [president, setPresident] = useState(() => initial('president'));
  const [member, setMember] = useState(() => initial('member'));
  const submission = useSubmit();
  const slotError = submission.fieldError('slotId');
  const juryError = submission.fieldError('examiners');
  // L'erreur du jury va sous le choix resté vide.
  const incomplete = president && !member ? 'member' : 'president';

  if (offered.length === 0) {
    return (
      <p className={styles.text}>
        Aucune plage libre à venir.{' '}
        <a href={pagePath('/soutenances')}>Ouvrez une plage dans la page des soutenances.</a>
      </p>
    );
  }

  const send = () => {
    const chosen: Examiner[] = [
      { teacherId: president, role: 'president' },
      { teacherId: member, role: 'member' },
    ];
    const examiners = chosen.filter((examiner) => examiner.teacherId);
    void submission.run(
      () =>
        current
          ? apiSend<Defense>('PUT', apiPath(`/defenses/${current.id}`), { slotId, examiners })
          : apiSend<Defense>('POST', apiPath('/defenses'), {
              assignmentId: file.id,
              slotId,
              examiners,
            }),
      onSaved,
    );
  };

  const teacherOptions = [
    { value: '', label: 'Choisir un enseignant' },
    ...eligible.map((teacher) => ({ value: teacher.id, label: personName(teacher) })),
  ];

  return (
    <Form submission={submission} onSubmit={send}>
      <Select
        label="Plage"
        name="slotId"
        required
        value={slotId}
        onChange={(event) => setSlotId(event.target.value)}
        error={slotError}
        options={[
          { value: '', label: 'Choisir une plage' },
          ...offered.map((slot) => ({
            value: slot.id,
            label: `${slotTime(slot)}, ${name(slot.roomId)}`,
          })),
        ]}
      />
      <fieldset className={styles.choices}>
        <legend>Jury</legend>
        <p className={styles.muted}>
          {name(file.supervisorId)}, qui encadre ce sujet, en est membre de droit et ne le préside
          pas.
        </p>
        <Select
          label="Président du jury"
          name="president"
          required
          value={president}
          onChange={(event) => setPresident(event.target.value)}
          error={incomplete === 'president' ? juryError : undefined}
          options={teacherOptions}
        />
        <Select
          label="Second examinateur"
          name="member"
          required
          value={member}
          onChange={(event) => setMember(event.target.value)}
          error={incomplete === 'member' ? juryError : undefined}
          options={teacherOptions}
        />
      </fieldset>
      {submission.error && !slotError && !juryError && (
        <SchedulingError session={session} error={submission.error} />
      )}
      <p className={styles.muted}>Les convocations sont envoyées à l’étudiant et au jury.</p>
      <Button type="submit" loading={submission.pending}>
        {current ? 'Enregistrer les modifications' : 'Programmer la soutenance'}
      </Button>
    </Form>
  );
}

/** Choix de la plage et des deux examinateurs, pour programmer ou modifier une soutenance. */
export function ScheduleForm(props: Props) {
  const slots = useApi<List<DefenseSlot>>(apiPath('/defense-slots?free=true'));
  const teachers = useActiveTeachers();
  return (
    <Loaded resource={slots}>
      {({ items }) => (
        <Loaded resource={teachers}>
          {(all) => <Fields {...props} slots={items} teachers={all} />}
        </Loaded>
      )}
    </Loaded>
  );
}
