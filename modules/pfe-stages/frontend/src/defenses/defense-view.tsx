'use client';

import { Fragment } from 'react';
import { formatDateTime, formatDayLong, formatTimeRange } from '../lib/format';
import { pagePath } from '../lib/paths';
import { isAdmin, type Session } from '../lib/session';
import { useNames } from '../lib/use-names';
import styles from '../ui/ui.module.css';
import { useNotice } from '../ui/use-notice';
import { DefenseActions } from './defense-actions';
import { ROLE_LABELS, juryOf } from './labels';
import { ReportSection } from './report-section';
import { DefenseStatusBadge } from './status-badge';
import type { Defense } from './types';

/** Une soutenance : date, salle, jury, rapport et ce que la personne peut y faire. */
export function DefenseView({
  session,
  defense,
  reload,
}: {
  session: Session;
  defense: Defense;
  reload: () => void;
}) {
  const jury = juryOf(defense);
  const { slot, studentId, supervisorId } = defense;
  const name = useNames(session, [studentId, slot.roomId, ...jury.map((seat) => seat.teacherId)]);
  const { notice, announce } = useNotice();
  // Le dossier n'est ouvert qu'à l'étudiant, à l'encadrant et à la scolarité.
  const seesFile =
    isAdmin(session) || session.personId === studentId || session.personId === supervisorId;

  const done = (text: string) => {
    announce(text);
    reload();
  };

  return (
    <>
      <p>
        <DefenseStatusBadge status={defense.status} />
      </p>
      {notice}
      <DefenseActions session={session} defense={defense} onDone={done} />
      <dl className={styles.details}>
        <dt>Sujet</dt>
        <dd>{defense.subjectTitle}</dd>
        <dt>Étudiant</dt>
        <dd>{name(studentId)}</dd>
        <dt>Date</dt>
        <dd>{formatDayLong(slot.startsAt)}</dd>
        <dt>Heure</dt>
        <dd>{formatTimeRange(slot.startsAt, slot.endsAt)}</dd>
        <dt>Salle</dt>
        <dd>{name(slot.roomId)}</dd>
        {jury.map((seat) => (
          <Fragment key={seat.teacherId}>
            <dt>{ROLE_LABELS[seat.role]}</dt>
            <dd>{name(seat.teacherId)}</dd>
          </Fragment>
        ))}
        {defense.heldAt && (
          <>
            <dt>Tenue constatée le</dt>
            <dd>{formatDateTime(defense.heldAt)}</dd>
          </>
        )}
        {defense.archivedAt && (
          <>
            <dt>Archivée le</dt>
            <dd>{formatDateTime(defense.archivedAt)}</dd>
          </>
        )}
      </dl>
      {seesFile && (
        <p>
          <a href={pagePath(`/dossiers/${defense.assignmentId}`)}>Voir le dossier</a>
        </p>
      )}
      <ReportSection
        session={session}
        defense={defense}
        onUploaded={() => done('Rapport déposé.')}
      />
    </>
  );
}
