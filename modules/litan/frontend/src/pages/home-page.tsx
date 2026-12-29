'use client';

import { useEffect, useState } from 'react';
import { Alert, PageHeader } from '@estin/shell-ui';
import { litanApi, type DashboardSummary } from '../api';
import { LITAN_PATHS } from '../paths';
import type { LitanPageProps } from '../space/with-space';
import { EQUIPMENT_STATUS_LABELS, LITAN_ROLE_LABELS } from '../ui/labels';

export function HomePage({ roles }: LitanPageProps) {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isAdmin = roles.includes('administration');

  useEffect(() => {
    litanApi
      .getDashboard()
      .then(setData)
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Impossible de charger le tableau de bord.'),
      );
  }, []);

  return (
    <>
      <PageHeader
        title="Matériel LITAN"
        description="Inventaire du laboratoire, stock des composants, emprunts, maintenance et demandes internes."
        actions={
          isAdmin ? (
            <a className="ds-button ds-button--primary" href={LITAN_PATHS.newEquipment}>
              Nouveau matériel
            </a>
          ) : undefined
        }
      />

      {error && <Alert tone="error">{error}</Alert>}

      {!data && !error && <p>Chargement du tableau de bord…</p>}

      {data && (
        <div style={{ display: 'grid', gap: '1.25rem' }}>
          <Alert tone="info">
            Connecté en tant que <strong>{data.actor.personId}</strong> — rôle LITAN :{' '}
            <strong>{LITAN_ROLE_LABELS[data.actor.litanRole] ?? data.actor.litanRole}</strong>.
          </Alert>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
              gap: '1rem',
            }}
          >
            <KpiCard
              label="Matériel actif"
              value={data.equipment.total}
              href={LITAN_PATHS.catalogue}
            />
            <KpiCard
              label="Emprunts en cours"
              value={data.loans.active}
              sub={`${data.loans.pending} en attente · ${data.loans.overdue} en retard`}
              href={LITAN_PATHS.loans}
            />
            <KpiCard
              label="Alertes stock faible"
              value={data.components.lowStock}
              sub={`sur ${data.components.total} composants`}
              href={LITAN_PATHS.components}
            />
            <KpiCard
              label="Pannes / interventions"
              value={data.maintenance.openInterventions}
              sub={`${data.maintenance.duePlans} plans préventifs dus`}
              href={LITAN_PATHS.maintenance}
            />
            <KpiCard
              label="Demandes ouvertes"
              value={data.requests.open}
              href={LITAN_PATHS.requests}
            />
          </div>

          <section>
            <h2>Répartition du matériel par état</h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '0.5rem' }}>
              {Object.entries(data.equipment.byStatus).map(([status, count]) => (
                <a
                  key={status}
                  href={`${LITAN_PATHS.catalogue}?status=${status}`}
                  style={{
                    border: '1px solid #cbd5e1',
                    borderRadius: '0.5rem',
                    padding: '0.6rem 1rem',
                    textDecoration: 'none',
                    color: 'inherit',
                  }}
                >
                  <strong>{count}</strong> {EQUIPMENT_STATUS_LABELS[status] ?? status}
                </a>
              ))}
            </div>
          </section>
        </div>
      )}
    </>
  );
}

function KpiCard({
  label,
  value,
  sub,
  href,
}: {
  label: string;
  value: number;
  sub?: string;
  href: string;
}) {
  return (
    <a
      href={href}
      style={{
        display: 'block',
        border: '1px solid #cbd5e1',
        borderRadius: '0.5rem',
        padding: '1rem',
        textDecoration: 'none',
        color: 'inherit',
      }}
    >
      <div style={{ fontSize: '0.875rem', color: '#475569' }}>{label}</div>
      <div style={{ fontSize: '1.75rem', fontWeight: 700, margin: '0.25rem 0' }}>{value}</div>
      {sub && <div style={{ fontSize: '0.8rem', color: '#64748b' }}>{sub}</div>}
    </a>
  );
}
