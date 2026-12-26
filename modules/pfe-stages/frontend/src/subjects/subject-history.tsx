'use client';

import { formatDateTime } from '../lib/format';
import { apiPath } from '../lib/paths';
import type { Session } from '../lib/session';
import { useApi, type List } from '../lib/use-api';
import { useNames } from '../lib/use-names';
import { Loaded } from '../ui/page-states';
import styles from '../ui/ui.module.css';
import type { SubjectEvent, SubjectStatus } from './types';

const EVENT_LABELS: Record<SubjectStatus, string> = {
  draft: 'Brouillon créé',
  submitted: 'Soumis à la scolarité',
  in_review: 'Vérification commencée',
  approved: 'Validé et publié',
  rejected: 'Refusé',
  changes_requested: 'Renvoyé pour modifications',
  closed: 'Complet : capacité atteinte',
};

const eventLabel = ({ fromStatus, toStatus }: SubjectEvent) =>
  fromStatus === 'closed' && toStatus === 'approved'
    ? 'Rouvert aux candidatures'
    : EVENT_LABELS[toStatus];

function Events({ session, events }: { session: Session; events: SubjectEvent[] }) {
  const name = useNames(
    session,
    events.map((event) => event.actorId),
  );
  return (
    <ol className={styles.list}>
      {events.map((event) => (
        <li key={event.id}>
          <strong>{eventLabel(event)}</strong>
          <p className={styles.muted}>
            {name(event.actorId)},{' '}
            <time dateTime={event.createdAt}>{formatDateTime(event.createdAt)}</time>
          </p>
          {event.reason && <p className={styles.text}>{event.reason}</p>}
        </li>
      ))}
    </ol>
  );
}

/** Qui a fait quoi, du plus ancien au plus récent ; pour l'auteur et la scolarité. */
export function SubjectHistory({ session, subjectId }: { session: Session; subjectId: string }) {
  const events = useApi<List<SubjectEvent>>(apiPath(`/subjects/${subjectId}/events`));
  return (
    <section className={styles.section}>
      <h2>Historique</h2>
      <Loaded resource={events}>
        {({ items }) => <Events session={session} events={items} />}
      </Loaded>
    </section>
  );
}
