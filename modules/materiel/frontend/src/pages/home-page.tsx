'use client';

import { useCallback, useState, type ReactNode } from 'react';
import { Alert, Button, PageHeader } from '@estin/shell-ui';
import { get, post } from '../api';
import { StockBadge } from '../components/badges';
import { formatDay, formatInstant, personLabel } from '../format';
import { useLoaded } from '../hooks';
import { fill, m } from '../i18n';
import { useMe } from '../lab/lab-frame';
import { paths } from '../paths';
import type { Dashboard, Notification, Page } from '../types';
import { Await, Pagination, ResponsiveTable, Section, css } from '../ui';

const loadDashboard = () => get<Dashboard>('/dashboard');

/** E2 : tableau de bord ; les blocs dépendent du rôle (US01, US10). */
export function HomePage() {
  const me = useMe();
  const { state, reload } = useLoaded(loadDashboard);
  return (
    <>
      <PageHeader
        title={m.home.title}
        description={fill(m.home.welcome, { name: me.name, role: m.labRoles[me.role] })}
      />
      <Await of={state} reload={reload}>
        {(board) => (
          <>
            <ul className={css.tiles}>
              <Tile value={board.equipment} label={m.home.equipment} href={paths.equipment} />
              {board.lead && (
                <>
                  <Tile
                    value={board.lead.lowStock}
                    label={m.home.lowStock}
                    href={paths.components}
                  />
                  <Tile
                    value={board.lead.pendingRequests}
                    label={m.home.pendingRequests}
                    href={paths.requestsToProcess}
                  />
                  <Tile
                    value={board.lead.openAnomalies}
                    label={m.home.openAnomalies}
                    href={paths.maintenance}
                  />
                  <Tile
                    value={board.lead.dueMaintenance}
                    label={m.home.dueMaintenance}
                    href={paths.preventive}
                  />
                </>
              )}
              {board.myLoans !== null && (
                <Tile value={board.myLoans} label={m.home.myLoans} href={paths.loans} />
              )}
              {board.myRequests !== null && (
                <Tile value={board.myRequests} label={m.home.myRequests} href={paths.requests} />
              )}
              {board.admin && (
                <Tile
                  value={board.admin.activeMembers}
                  label={m.home.activeMembers}
                  href={paths.members}
                />
              )}
            </ul>
            {board.admin &&
              (board.admin.lastBackup ? (
                <p>
                  {m.home.lastBackup} : <strong>{formatInstant(board.admin.lastBackup.at)}</strong>
                </p>
              ) : (
                <Alert tone="warning">{m.home.noBackup}</Alert>
              ))}
            {board.lead && <LeadBlocks lead={board.lead} />}
          </>
        )}
      </Await>
      <Notifications />
    </>
  );
}

const Tile = ({ value, label, href }: { value: number; label: string; href: string }) => (
  <li>
    <a className={css.tile} href={href}>
      <span className={css.tileValue}>{value}</span>
      {label}
    </a>
  </li>
);

function LeadBlocks({ lead }: { lead: NonNullable<Dashboard['lead']> }) {
  return (
    <div className={css.columns}>
      <Section title={m.home.stockAlerts}>
        <ResponsiveTable
          caption={m.home.stockAlerts}
          rows={lead.alerts}
          rowKey={(row) => row.id}
          empty={m.home.noStockAlert}
          columns={[
            {
              key: 'name',
              header: m.loans.component,
              card: 'title',
              render: (row) => <a href={paths.component(row.id)}>{row.name}</a>,
            },
            {
              key: 'quantity',
              header: m.components.quantity,
              align: 'right',
              render: (row) => row.quantity,
            },
            {
              key: 'threshold',
              header: m.components.threshold,
              align: 'right',
              render: (row) => row.threshold,
            },
            {
              key: 'low',
              header: m.components.stock,
              render: (row) => <StockBadge low={row.low} />,
            },
          ]}
        />
      </Section>
      <Section title={m.home.toProcess}>
        <ResponsiveTable
          caption={m.home.toProcess}
          rows={lead.toProcess}
          rowKey={(row) => row.id}
          empty={m.home.nothingToProcess}
          columns={[
            {
              key: 'designation',
              header: m.requests.details,
              card: 'title',
              render: (row) => (
                <a href={paths.request(row.id)}>
                  {row.designation}
                  {row.quantity > 1 && ` (×${row.quantity})`}
                </a>
              ),
            },
            {
              key: 'requester',
              header: m.requests.requester,
              render: (row) => personLabel(row.requester),
            },
            { key: 'date', header: m.common.date, render: (row) => formatDay(row.createdAt) },
          ]}
        />
      </Section>
    </div>
  );
}

const TARGETS: Record<Notification['type'], (id: string) => string> = {
  low_stock: paths.component,
  anomaly_reported: paths.anomaly,
  anomaly_updated: paths.anomaly,
  request_submitted: paths.request,
  request_updated: paths.request,
  maintenance_due: () => paths.preventive,
};

/** Statut dans une phrase : « Demande validée : … ». */
const statusOf = (notice: Notification): string => {
  const labels: Record<string, string> =
    notice.type === 'request_updated' ? m.requests.statuses : m.maintenance.statuses;
  return (labels[notice.status ?? ''] ?? '').toLowerCase();
};

function Notifications() {
  const [page, setPage] = useState(1);
  const { state, reload } = useLoaded(
    useCallback(
      () => get<Page<Notification> & { unread: number }>('/notifications', { page }),
      [page],
    ),
  );
  const mark = async (path: string) => {
    await post(path).catch(() => undefined);
    reload();
  };
  const text = (notice: Notification): ReactNode => (
    <a href={TARGETS[notice.type](notice.targetId)}>
      {fill(m.notifications[notice.type], { subject: notice.subject, status: statusOf(notice) })}
    </a>
  );
  return (
    <Section title={m.home.notifications}>
      <Await of={state} reload={reload}>
        {(notices) =>
          notices.data.length === 0 ? (
            <p>{m.home.noNotification}</p>
          ) : (
            <>
              {notices.unread > 0 && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void mark('/notifications/read')}
                >
                  {m.home.readAll}
                </Button>
              )}
              <ul className={css.plainList}>
                {notices.data.map((notice) => (
                  <li key={notice.id} className={notice.readAt ? undefined : css.unread}>
                    <span className={css.inline}>
                      <span>{formatDay(notice.createdAt)}</span>
                      {text(notice)}
                      {!notice.readAt && (
                        <>
                          <span className="ds-visually-hidden">({m.home.unread})</span>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => void mark(`/notifications/${notice.id}/read`)}
                          >
                            {m.home.markRead}
                          </Button>
                        </>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              <Pagination page={notices.pagination} onChange={setPage} />
            </>
          )
        }
      </Await>
    </Section>
  );
}
