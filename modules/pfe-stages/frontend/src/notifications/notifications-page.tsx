'use client';

import { useId, useState } from 'react';
import { Alert, Button, PageHeader, apiRequest, apiSend } from '@estin/shell-ui';
import { countOf, formatDateTime } from '../lib/format';
import { apiPath, pagePath } from '../lib/paths';
import type { Session } from '../lib/session';
import { useNames } from '../lib/use-names';
import { useSubmit } from '../lib/use-submit';
import { Badge } from '../ui/badge';
import { EmptyState } from '../ui/empty-state';
import { Loaded } from '../ui/page-states';
import { Screen } from '../ui/screen';
import styles from '../ui/ui.module.css';
import { describeNotification, namedIds } from './sentences';
import type { Inbox, Notification } from './types';

const readPath = (id: string) => apiPath(`/notifications/${id}/read`);

/** La page change aussitôt : `keepalive` laisse la demande partir malgré tout. */
function markOnOpen({ id, read }: Notification) {
  if (read) return;
  apiRequest(readPath(id), { method: 'POST', keepalive: true }).catch(() => undefined);
}

function Entries({ session, data, reload }: { session: Session; data: Inbox; reload: () => void }) {
  const marking = useSubmit();
  const [target, setTarget] = useState<string>();
  const name = useNames(session, data.items.flatMap(namedIds));
  const sentenceId = useId();
  const unread = data.unreadCount;

  /** Le bouton disparaît avec le marquage : le focus passe au lien de l’avis `focused`. */
  const mark = (key: string, path: string, focused: string | undefined) => {
    setTarget(key);
    void marking.run(
      () => apiSend('POST', path),
      () => {
        document.getElementById(`${sentenceId}-${focused}`)?.focus();
        reload();
      },
    );
  };

  return (
    <>
      <PageHeader
        title="Avis"
        description={
          unread === 0 ? 'Tout est lu.' : `${countOf(unread, 'avis non lu', 'avis non lus')}.`
        }
        actions={
          unread > 0 && (
            <Button
              variant="secondary"
              loading={marking.pending && target === 'all'}
              onClick={() => mark('all', apiPath('/notifications/read'), data.items[0]?.id)}
            >
              Tout marquer comme lu
            </Button>
          )
        }
      />
      {marking.error && <Alert tone="error">{marking.error.message}</Alert>}
      {data.items.length === 0 ? (
        <EmptyState>Aucun avis. Les décisions qui vous concernent apparaîtront ici.</EmptyState>
      ) : (
        <ul className={styles.list}>
          {data.items.map((notification) => {
            const { text, reason } = describeNotification(notification, name);
            const id = `${sentenceId}-${notification.id}`;
            return (
              <li key={notification.id}>
                {!notification.read && (
                  <>
                    <Badge tone="info">Non lu</Badge>{' '}
                  </>
                )}
                <a
                  id={id}
                  href={pagePath(notification.link)}
                  onClick={() => markOnOpen(notification)}
                >
                  {text}
                </a>
                {reason && <p className={styles.text}>{reason}</p>}
                <p className={styles.muted}>
                  <time dateTime={notification.createdAt}>
                    {formatDateTime(notification.createdAt)}
                  </time>
                </p>
                {!notification.read && (
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-describedby={id}
                    loading={marking.pending && target === notification.id}
                    onClick={() =>
                      mark(notification.id, readPath(notification.id), notification.id)
                    }
                  >
                    Marquer comme lu
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export function NotificationsPage() {
  return (
    <Screen section="/avis">
      {(session, inbox) => (
        <Loaded resource={inbox}>
          {(data) => <Entries session={session} data={data} reload={inbox.reload} />}
        </Loaded>
      )}
    </Screen>
  );
}
