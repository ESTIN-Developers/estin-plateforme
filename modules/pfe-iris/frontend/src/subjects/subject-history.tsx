import { formatDateTime } from '../lib/format';
import styles from '../ui/ui.module.css';
import { statusLabel } from './labels';
import type { SubjectEvent } from './types';

export function SubjectHistory({ events }: { events: SubjectEvent[] }) {
  if (events.length === 0) {
    return (
      <section className={styles['section']}>
        <h2 className={styles['sectionTitle']}>Historique des décisions</h2>
        <p className={styles['cardMeta']}>Aucun événement enregistré pour ce sujet.</p>
      </section>
    );
  }

  return (
    <section className={styles['section']}>
      <h2 className={styles['sectionTitle']}>Historique des décisions</h2>
      <ol className={styles['timeline']}>
        {events.map((event) => (
          <li key={event.id} className={styles['timelineItem']}>
            <strong>
              {event.fromStatus
                ? `${statusLabel(event.fromStatus)} → ${statusLabel(event.toStatus)}`
                : `Création (${statusLabel(event.toStatus)})`}
            </strong>
            <p className={styles['cardMeta']}>
              Par {event.actorId} · Le {formatDateTime(event.createdAt)}
            </p>
            {event.comment && <p className={styles['definitionValue']}>{event.comment}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}
