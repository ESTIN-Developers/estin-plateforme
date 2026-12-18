'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  Alert,
  Button,
  DataTable,
  PageHeader,
  announceNotificationsRead,
  keepRefs,
} from '../../ui';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type Notification,
} from '../../api';
import { LoadErrorAlert } from '../../components/error-alert';
import { Pager } from '../../components/pager';
import { errorMessage } from '../../errors';
import { NOTIFICATION_EVENT_LABELS, formatDateTime, labelOf } from '../../format';
import { safeModuleLink } from '../../paths';
import { useFocusWhen } from '../../submit-focus';
import { useApiData } from '../../use-api-data';

const PAGE_SIZE = 30;

/** Avis de l'utilisateur connecté (`avis`), du plus récent au plus ancien, lus ou non. */
export function NotificationsPage() {
  const [page, setPage] = useState(1);
  const load = useCallback(() => listNotifications({ page, pageSize: PAGE_SIZE }), [page]);
  const { state, reload } = useApiData(load);
  const [pending, setPending] = useState<number | 'all' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  // « Tout marquer comme lu » : confirmation en tête de page, qui reçoit le focus (N-2).
  const [allDone, setAllDone] = useState(false);
  // Avis marqué comme lu, dont le bouton disparaît au rechargement de la liste (M-8).
  const marked = useRef<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const doneRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  useFocusWhen(allDone, doneRef);
  useFocusWhen(actionError, errorRef);

  // Liste rechargée sans le bouton de l'avis marqué : focus sur le bouton de l'avis non lu suivant,
  // sinon sur le titre de la liste (M-8). On attend la liste rechargée, pas la réponse du marquage.
  useEffect(() => {
    if (marked.current === null || state.status === 'loading') return;
    const rows = state.status === 'ready' ? state.data.data : [];
    const index = rows.findIndex((row) => row.id === marked.current);
    if (index !== -1 && !rows[index]?.read) return;
    marked.current = null;
    const next = index === -1 ? undefined : rows.slice(index + 1).find((row) => !row.read);
    const button =
      next && listRef.current?.querySelector<HTMLButtonElement>(`[data-notice="${next.id}"]`);
    (button ?? headingRef.current)?.focus();
  }, [state]);

  const markRead = async (target: number | 'all') => {
    setPending(target);
    setActionError(null);
    setAllDone(false);
    marked.current = null;
    setAnnouncement('');
    try {
      await (target === 'all' ? markAllNotificationsRead() : markNotificationRead(target));
      // Le nombre de non-lus de l'en-tête suit la page, sans rechargement (N3-1).
      announceNotificationsRead(target === 'all' ? 'all' : 1);
      if (target === 'all') {
        setAllDone(true);
      } else {
        marked.current = target;
        setAnnouncement('Avis marqué comme lu.');
      }
      reload();
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setPending(null);
    }
  };

  const hasUnread = state.status === 'ready' && state.data.data.some((item) => !item.read);

  return (
    <>
      <PageHeader
        title="Avis"
        description="Décisions, dépôts et rappels qui vous concernent, du plus récent au plus ancien."
        actions={
          hasUnread && (
            <Button loading={pending === 'all'} onClick={() => void markRead('all')}>
              Tout marquer comme lu
            </Button>
          )
        }
      />
      {/* Annonce discrète d'un avis marqué comme lu, sans bandeau (M-8). */}
      <p className="vh" role="status">
        {announcement}
      </p>
      {allDone && (
        <Alert tone="success" ref={doneRef}>
          Tous les avis sont marqués comme lus.
        </Alert>
      )}
      {actionError && (
        <Alert tone="error" ref={errorRef}>
          {actionError}
        </Alert>
      )}
      <section ref={listRef} aria-labelledby={headingId}>
        <h2 id={headingId} ref={headingRef} tabIndex={-1}>
          Mes avis
        </h2>
        {state.status === 'loading' && <p>Chargement des avis…</p>}
        {state.status === 'error' && (
          <LoadErrorAlert error={state.error} title="Avis indisponibles" />
        )}
        {state.status === 'ready' && (
          <>
            <DataTable<Notification>
              caption="Mes avis"
              hideCaption
              columns={[
                {
                  key: 'createdAt',
                  header: 'Date',
                  nowrap: true,
                  render: (row) => formatDateTime(row.createdAt),
                },
                {
                  key: 'event',
                  header: 'Type',
                  render: (row) => labelOf(NOTIFICATION_EVENT_LABELS, row.event),
                },
                {
                  key: 'message',
                  header: 'Avis',
                  render: (row) => <NotificationText item={row} />,
                },
                {
                  key: 'read',
                  header: 'État',
                  nowrap: true,
                  render: (row) => (row.read ? 'Lu' : 'Non lu'),
                },
                {
                  key: 'action',
                  header: 'Action',
                  render: (row) =>
                    !row.read && (
                      <Button
                        variant="ghost"
                        size="sm"
                        data-notice={row.id}
                        loading={pending === row.id}
                        aria-label={`Marquer comme lu\u00a0: ${row.message}`}
                        onClick={() => void markRead(row.id)}
                      >
                        Marquer comme lu
                      </Button>
                    ),
                },
              ]}
              rows={state.data.data}
              getRowKey={(row) => String(row.id)}
              emptyMessage="Aucun avis pour l'instant. Vous serez prévenu ici de chaque décision qui vous concerne."
            />
            <Pager
              pagination={state.data.pagination}
              label="Pages des avis"
              noun={['avis', 'avis']}
              onPageChange={setPage}
            />
          </>
        )}
      </section>
    </>
  );
}

function NotificationText({ item }: { item: Notification }) {
  const link = safeModuleLink(item.link);
  const message = keepRefs(item.message);
  const text = link ? <a href={link}>{message}</a> : message;
  return item.read ? text : <strong>{text}</strong>;
}
