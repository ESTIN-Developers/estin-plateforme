'use client';

import { useId, useState } from 'react';
import { Button, DataTable, apiSend } from '@estin/shell-ui';
import { countOf, formatDate } from '../lib/format';
import { apiPath, pagePath } from '../lib/paths';
import type { Session } from '../lib/session';
import { useNames } from '../lib/use-names';
import { useSubmit } from '../lib/use-submit';
import type { Subject } from '../subjects/types';
import { Badge } from '../ui/badge';
import { Checkbox } from '../ui/checkbox';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { Select } from '../ui/select';
import { TextArea } from '../ui/text-area';
import styles from '../ui/ui.module.css';
import { freePlaces } from './places';
import type { Assignment } from './types';

interface Action {
  kind: 'cancellation' | 'change';
  assignment: Assignment;
}

/** Les affectations de l'année, que la scolarité peut annuler ou déplacer avec un motif. */
export function AssignedStudents({
  session,
  assignments,
  subjects,
  onDone,
}: {
  session: Session;
  /** Actives et annulées. */
  assignments: Assignment[];
  subjects: Subject[];
  onDone: (message: string) => void;
}) {
  const [withCancelled, setWithCancelled] = useState(false);
  const [action, setAction] = useState<Action>();
  const [subjectId, setSubjectId] = useState('');
  const [reason, setReason] = useState('');
  const sending = useSubmit();
  const noTargetId = useId();
  const name = useNames(session, [
    ...assignments.flatMap((a) => [a.studentId, a.supervisorId]),
    ...subjects.map((s) => s.supervisorId),
  ]);

  const active = assignments.filter((assignment) => assignment.status === 'active');
  const rows = withCancelled ? assignments : active;
  /** Sujets validés de la même année où il reste une place. */
  const targetsOf = (assignment: Assignment) =>
    subjects.filter(
      (subject) =>
        subject.status === 'approved' &&
        subject.academicYear === assignment.academicYear &&
        subject.id !== assignment.subjectId &&
        freePlaces(subject, assignments) > 0,
    );
  const student = action ? name(action.assignment.studentId) : '';
  const changing = action?.kind === 'change';

  const open = (next: Action) => {
    setSubjectId('');
    setReason('');
    setAction(next);
  };

  const confirm = ({ kind, assignment }: Action) =>
    void sending.run(
      () =>
        apiSend(
          'POST',
          apiPath(`/assignments/${assignment.id}/${kind}`),
          kind === 'change' ? { subjectId, reason } : { reason },
        ),
      () => {
        setAction(undefined);
        onDone(
          kind === 'change'
            ? 'Sujet changé. L’étudiant a été prévenu.'
            : 'Affectation annulée. L’étudiant a été prévenu.',
        );
      },
    );

  return (
    <>
      <Checkbox
        label="Afficher aussi les affectations annulées"
        name="withCancelled"
        checked={withCancelled}
        onChange={(event) => setWithCancelled(event.target.checked)}
      />
      <p role="status" className={styles.count}>
        {countOf(active.length, 'étudiant affecté', 'étudiants affectés')}
      </p>
      <DataTable
        caption="Affectations de l’année"
        hideCaption
        rows={rows}
        getRowKey={(assignment) => assignment.id}
        emptyMessage="Aucun étudiant affecté. Les encadrants affectent en acceptant une candidature."
        columns={[
          { key: 'studentId', header: 'Étudiant', render: (a) => name(a.studentId) },
          {
            key: 'subjectTitle',
            header: 'Sujet',
            render: (a) => <a href={pagePath(`/sujets/${a.subjectId}`)}>{a.subjectTitle}</a>,
          },
          { key: 'supervisorId', header: 'Encadrant', render: (a) => name(a.supervisorId) },
          { key: 'createdAt', header: 'Affecté le', render: (a) => formatDate(a.createdAt) },
          {
            key: 'status',
            header: 'État',
            render: (a) => (
              <>
                {a.status === 'active' ? (
                  <Badge tone="success">Active</Badge>
                ) : (
                  <Badge>Annulée</Badge>
                )}
                {a.cancelledAt && <p className={styles.muted}>Le {formatDate(a.cancelledAt)}</p>}
                {a.reason && <p className={styles.muted}>Motif : {a.reason}</p>}
              </>
            ),
          },
          {
            key: 'actions',
            header: 'Actions',
            render: (a) => {
              if (a.status !== 'active') return null;
              const noTarget = targetsOf(a).length === 0;
              const describedBy = `${noTargetId}-${a.id}`;
              return (
                <>
                  <div className={styles.actions}>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={noTarget}
                      aria-describedby={noTarget ? describedBy : undefined}
                      aria-label={`Changer de sujet : ${name(a.studentId)}`}
                      onClick={() => open({ kind: 'change', assignment: a })}
                    >
                      Changer de sujet
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Annuler l’affectation de ${name(a.studentId)}`}
                      onClick={() => open({ kind: 'cancellation', assignment: a })}
                    >
                      Annuler l’affectation
                    </Button>
                  </div>
                  {noTarget && (
                    <p id={describedBy} className={styles.muted}>
                      Aucun autre sujet validé n’a de place libre.
                    </p>
                  )}
                </>
              );
            },
          },
        ]}
      />
      <ConfirmDialog
        open={action !== undefined}
        title={
          changing ? `Changer le sujet de ${student}` : `Annuler l’affectation de ${student} ?`
        }
        confirmLabel={changing ? 'Changer de sujet' : 'Annuler l’affectation'}
        cancelLabel="Garder"
        danger={!changing}
        submission={sending}
        onConfirm={() => action && confirm(action)}
        onClose={() => setAction(undefined)}
      >
        <p>
          {changing
            ? 'L’affectation actuelle est annulée et conservée. L’étudiant sera prévenu.'
            : 'L’étudiant sera prévenu. Si le sujet était complet, il rouvre aux candidatures.'}
        </p>
        {action && changing && (
          <Select
            label="Nouveau sujet"
            name="subjectId"
            required
            value={subjectId}
            onChange={(event) => setSubjectId(event.target.value)}
            error={sending.fieldError('subjectId')}
            options={[
              { value: '', label: 'Choisir un sujet' },
              ...targetsOf(action.assignment).map((subject) => ({
                value: subject.id,
                label: `${subject.title} (${name(subject.supervisorId)}, ${countOf(
                  freePlaces(subject, assignments),
                  'place libre',
                  'places libres',
                )})`,
              })),
            ]}
          />
        )}
        <TextArea
          label="Motif"
          name="reason"
          hint="Au moins 10 caractères. L’étudiant le lira."
          required
          maxLength={2000}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          error={sending.fieldError('reason')}
        />
      </ConfirmDialog>
    </>
  );
}
