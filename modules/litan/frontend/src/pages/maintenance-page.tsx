'use client';

import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, DataTable, PageHeader, TextField } from '@estin/shell-ui';
import {
  litanApi,
  type EquipmentItem,
  type InterventionItem,
  type MaintenancePlanItem,
} from '../api';
import type { LitanPageProps } from '../space/with-space';
import { formatDate, INTERVENTION_STATUS_LABELS, INTERVENTION_TYPE_LABELS } from '../ui/labels';

export function MaintenancePage({ roles }: LitanPageProps) {
  const isAdmin = roles.includes('administration');
  const [interventions, setInterventions] = useState<InterventionItem[]>([]);
  const [plans, setPlans] = useState<MaintenancePlanItem[]>([]);
  const [equipments, setEquipments] = useState<EquipmentItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [planEqId, setPlanEqId] = useState('');
  const [intervalMonths, setIntervalMonths] = useState('6');
  const [nextDueAt, setNextDueAt] = useState('');

  const load = useCallback(async () => {
    const ints = await litanApi.listInterventions();
    setInterventions(ints.items);
    if (isAdmin) {
      const [p, eq] = await Promise.all([
        litanApi.listMaintenancePlans(),
        litanApi.listEquipment({ pageSize: '100' }),
      ]);
      setPlans(p.items);
      setEquipments(eq.items);
    }
    setError(null);
  }, [isAdmin]);

  useEffect(() => {
    let active = true;
    litanApi
      .listInterventions()
      .then(async (ints) => {
        if (!active) return;
        setInterventions(ints.items);
        if (isAdmin) {
          const [p, eq] = await Promise.all([
            litanApi.listMaintenancePlans(),
            litanApi.listEquipment({ pageSize: '100' }),
          ]);
          if (!active) return;
          setPlans(p.items);
          setEquipments(eq.items);
        }
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : 'Erreur lors du chargement de la maintenance.',
        );
      });
    return () => {
      active = false;
    };
  }, [isAdmin]);

  async function onClose(id: string) {
    const result = window.prompt("Résultat de l'intervention (obligatoire) :");
    if (!result || result.trim().length < 3) return;
    setError(null);
    setNotice(null);
    try {
      await litanApi.closeIntervention(id, { result: result.trim() });
      setNotice('Intervention clôturée et matériel remis disponible.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Clôture impossible.');
    }
  }

  async function onCreatePlan(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await litanApi.createMaintenancePlan({
        equipmentId: planEqId,
        intervalMonths: Number(intervalMonths) || 6,
        nextDueAt,
      });
      setPlanEqId('');
      setNextDueAt('');
      setNotice('Plan de maintenance préventive créé.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Création du plan impossible.');
    }
  }

  async function onTogglePlan(plan: MaintenancePlanItem) {
    setError(null);
    try {
      await litanApi.updateMaintenancePlan(plan.id, { isActive: !plan.isActive });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Modification impossible.');
    }
  }

  return (
    <>
      <PageHeader
        title="Maintenance et interventions"
        description="Suivi des pannes signalées, des interventions et des plans de maintenance préventive."
        actions={
          isAdmin ? (
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <a
                className="ds-button ds-button--secondary"
                href="/api/v1/litan/interventions/export?format=xlsx"
              >
                Export Excel
              </a>
              <a
                className="ds-button ds-button--secondary"
                href="/api/v1/litan/interventions/export?format=pdf"
              >
                Export PDF
              </a>
            </div>
          ) : undefined
        }
      />

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <section style={{ marginBottom: '1.5rem' }}>
        <h2>Interventions</h2>
        <DataTable
          caption="Interventions de maintenance"
          hideCaption
          rows={interventions}
          getRowKey={(row) => row.id}
          emptyMessage="Aucune intervention enregistrée."
          columns={[
            { key: 'date', header: 'Date', render: (row) => formatDate(row.date) },
            {
              key: 'equipment',
              header: 'Matériel',
              render: (row) => `${row.equipment.reference} — ${row.equipment.designation}`,
            },
            {
              key: 'type',
              header: 'Type',
              render: (row) => INTERVENTION_TYPE_LABELS[row.type] ?? row.type,
            },
            {
              key: 'status',
              header: 'Statut',
              render: (row) => INTERVENTION_STATUS_LABELS[row.status] ?? row.status,
            },
            {
              key: 'detail',
              header: 'Description / Résultat',
              render: (row) => row.result ?? row.description ?? '—',
            },
            ...(isAdmin
              ? [
                  {
                    key: 'actions',
                    header: 'Actions',
                    render: (row: InterventionItem) =>
                      row.status === 'OPEN' ? (
                        <Button size="sm" onClick={() => onClose(row.id)}>
                          Clôturer
                        </Button>
                      ) : (
                        '—'
                      ),
                  },
                ]
              : []),
          ]}
        />
      </section>

      {isAdmin && (
        <section>
          <h2>Plans de maintenance préventive</h2>
          <form
            onSubmit={onCreatePlan}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '0.75rem',
              alignItems: 'end',
              marginBottom: '1rem',
            }}
          >
            <div className="ds-field">
              <label className="ds-field__label" htmlFor="plan-eq">
                Matériel
              </label>
              <select
                id="plan-eq"
                className="ds-field__input"
                required
                value={planEqId}
                onChange={(e) => setPlanEqId(e.target.value)}
              >
                <option value="">Choisir un matériel…</option>
                {equipments.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.reference} — {e.designation}
                  </option>
                ))}
              </select>
            </div>
            <TextField
              label="Périodicité (mois)"
              name="intervalMonths"
              type="number"
              min={1}
              max={60}
              required
              value={intervalMonths}
              onChange={(e) => setIntervalMonths(e.target.value)}
            />
            <TextField
              label="Prochaine échéance"
              name="nextDueAt"
              type="date"
              required
              value={nextDueAt}
              onChange={(e) => setNextDueAt(e.target.value)}
            />
            <Button type="submit">Planifier</Button>
          </form>

          <DataTable
            caption="Plans préventifs"
            hideCaption
            rows={plans}
            getRowKey={(row) => row.id}
            emptyMessage="Aucun plan préventif défini."
            columns={[
              {
                key: 'equipment',
                header: 'Matériel',
                render: (row) => `${row.equipment.reference} — ${row.equipment.designation}`,
              },
              { key: 'intervalMonths', header: 'Intervalle (mois)', align: 'right' },
              {
                key: 'nextDueAt',
                header: 'Prochaine échéance',
                render: (row) => formatDate(row.nextDueAt),
              },
              {
                key: 'state',
                header: 'État',
                render: (row) =>
                  !row.isActive ? 'Inactif' : row.isDue ? 'Échéance dépassée' : 'Actif',
              },
              {
                key: 'actions',
                header: 'Actions',
                render: (row) => (
                  <Button size="sm" variant="secondary" onClick={() => onTogglePlan(row)}>
                    {row.isActive ? 'Désactiver' : 'Activer'}
                  </Button>
                ),
              },
            ]}
          />
        </section>
      )}
    </>
  );
}
