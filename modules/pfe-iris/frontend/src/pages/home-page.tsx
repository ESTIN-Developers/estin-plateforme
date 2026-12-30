'use client';

import { useEffect, useState } from 'react';
import { Button, PageHeader, apiGet, apiSend } from '@estin/shell-ui';
import {
  METRIC_LABELS,
  type DashboardResponse,
  type NotificationItem,
  type NotificationListResponse,
} from '../follow-up/types';
import { getErrorMessage } from '../lib/api-errors';
import { formatDateTime } from '../lib/format';
import { useIdentity } from '../lib/use-identity';
import { subjectsNavItems } from '../subjects/subject-list-page';
import { Badge } from '../ui/badge';
import { ModuleNav } from '../ui/module-nav';
import { EmptyState, ErrorState, LoadingState } from '../ui/page-states';
import styles from '../ui/ui.module.css';

const ROLE_DESCRIPTIONS: Record<DashboardResponse['role'], string> = {
  administration: "Vue d'ensemble des sujets, candidatures, dossiers et soutenances de l'année.",
  teacher: 'Suivi de vos sujets, candidatures reçues, autorisations et jurys.',
  'department-head': 'Suivi de vos sujets, candidatures reçues, autorisations et jurys.',
  student: 'Suivi de vos candidatures, de votre dossier PFE et de votre soutenance.',
};

export function DashboardView({ dashboard }: { dashboard: DashboardResponse }) {
  const entries = Object.entries(dashboard.metrics);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ds-space-4)' }}>
      <p className={styles['cardMeta']}>
        Année universitaire : <strong>{dashboard.academicYearId}</strong> —{' '}
        {ROLE_DESCRIPTIONS[dashboard.role]}
      </p>

      <div className={styles['kpiRow']}>
        {entries.map(([key, value]) => (
          <div key={key} className={styles['kpiCard']}>
            <p className={styles['kpiValue']}>{value}</p>
            <p className={styles['kpiLabel']}>{METRIC_LABELS[key] ?? key}</p>
          </div>
        ))}
      </div>

      <section className={styles['section']}>
        <h2 className={styles['sectionTitle']}>Actions à traiter</h2>
        {dashboard.todo.length === 0 ? (
          <EmptyState title="Aucune action en attente" />
        ) : (
          <ul className={styles['timeline']}>
            {dashboard.todo.map((item) => (
              <li key={`${item.link}-${item.label}`} className={styles['timelineItem']}>
                <div className={styles['cardHeader']}>
                  <a className={styles['inlineLink']} href={item.link}>
                    {item.label}
                  </a>
                  <Badge tone={item.count > 0 ? 'warning' : 'neutral'}>{item.count}</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function NotificationsPanelView({
  notifications,
  unreadOnly,
  markingId,
  onToggleUnread,
  onMarkRead,
}: {
  notifications: NotificationItem[];
  unreadOnly: boolean;
  markingId?: string | null;
  onToggleUnread?: () => void;
  onMarkRead?: (id: string) => void;
}) {
  return (
    <section className={styles['section']} style={{ marginTop: 'var(--ds-space-4)' }}>
      <div className={styles['cardHeader']}>
        <h2 className={styles['sectionTitle']}>Notifications</h2>
        {onToggleUnread && (
          <Button variant="secondary" size="sm" onClick={onToggleUnread}>
            {unreadOnly ? 'Afficher toutes' : 'Non lues uniquement'}
          </Button>
        )}
      </div>

      {notifications.length === 0 ? (
        <EmptyState
          title={unreadOnly ? 'Aucune notification non lue' : 'Aucune notification'}
          description="Les décisions de sujets, candidatures, affectations, autorisations et soutenances apparaîtront ici."
        />
      ) : (
        <ul className={styles['timeline']}>
          {notifications.map((notif) => (
            <li key={notif.id} className={styles['timelineItem']}>
              <div className={styles['cardHeader']}>
                <div className={styles['actions']}>
                  <Badge tone={notif.readAt ? 'neutral' : 'info'}>
                    {notif.readAt ? 'Lue' : 'Nouvelle'}
                  </Badge>
                  <span className={styles['cardMeta']}>{formatDateTime(notif.createdAt)}</span>
                </div>
                {!notif.readAt && onMarkRead && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={markingId === notif.id}
                    onClick={() => onMarkRead(notif.id)}
                  >
                    {markingId === notif.id ? 'Validation…' : 'Marquer comme lue'}
                  </Button>
                )}
              </div>
              <p className={styles['cardBody']} style={{ marginTop: 'var(--ds-space-2)' }}>
                {notif.message}{' '}
                {notif.link && (
                  <a className={styles['inlineLink']} href={notif.link}>
                    Ouvrir
                  </a>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function HomePage() {
  const identity = useIdentity();
  const [dashboardState, setDashboardState] = useState<
    | { kind: 'loading' }
    | { kind: 'ready'; dashboard: DashboardResponse }
    | { kind: 'error'; message: string }
  >({ kind: 'loading' });
  const [notifState, setNotifState] = useState<
    | { kind: 'loading' }
    | { kind: 'ready'; items: NotificationItem[] }
    | { kind: 'error'; message: string }
  >({ kind: 'loading' });
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const user = identity.kind === 'ready' ? identity.user : null;

  useEffect(() => {
    if (!user) return;
    let active = true;
    apiGet<DashboardResponse>('/api/v1/pfe-iris/dashboards/me')
      .then((dashboard) => {
        if (active) setDashboardState({ kind: 'ready', dashboard });
      })
      .catch((error: unknown) => {
        if (active) setDashboardState({ kind: 'error', message: getErrorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [user, refreshKey]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const qs = unreadOnly ? '?unreadOnly=true&pageSize=20' : '?pageSize=20';
    apiGet<NotificationListResponse>(`/api/v1/pfe-iris/notifications${qs}`)
      .then((response) => {
        if (active) setNotifState({ kind: 'ready', items: response.data });
      })
      .catch((error: unknown) => {
        if (active) setNotifState({ kind: 'error', message: getErrorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [user, unreadOnly, refreshKey]);

  const handleMarkRead = async (id: string) => {
    setMarkingId(id);
    try {
      await apiSend<NotificationItem>('PATCH', `/api/v1/pfe-iris/notifications/${id}/read`);
      setRefreshKey((k) => k + 1);
    } finally {
      setMarkingId(null);
    }
  };

  if (identity.kind === 'loading') {
    return (
      <>
        <PageHeader title="PFE IRIS" description="Tableau de bord des projets de fin d’études." />
        <LoadingState message="Connexion à l'API du module…" />
      </>
    );
  }

  if (identity.kind === 'error') {
    return (
      <>
        <PageHeader title="PFE IRIS" />
        <ErrorState message={identity.message} />
      </>
    );
  }

  return (
    <>
      <ModuleNav items={subjectsNavItems(identity.user, '')} />
      <PageHeader
        title="PFE IRIS"
        description="Tableau de bord des projets de fin d’études."
        actions={
          <a className="ds-button ds-button--secondary" href="/pfe-iris/aide">
            Aide
          </a>
        }
      />

      {dashboardState.kind === 'loading' && (
        <LoadingState message="Chargement du tableau de bord…" />
      )}
      {dashboardState.kind === 'error' && <ErrorState message={dashboardState.message} />}
      {dashboardState.kind === 'ready' && <DashboardView dashboard={dashboardState.dashboard} />}

      {notifState.kind === 'loading' && <LoadingState message="Chargement des notifications…" />}
      {notifState.kind === 'error' && <ErrorState message={notifState.message} />}
      {notifState.kind === 'ready' && (
        <NotificationsPanelView
          notifications={notifState.items}
          unreadOnly={unreadOnly}
          markingId={markingId}
          onToggleUnread={() => setUnreadOnly((prev) => !prev)}
          onMarkRead={(id) => void handleMarkRead(id)}
        />
      )}
    </>
  );
}
