'use client';

import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, DataTable, PageHeader } from '@estin/shell-ui';
import { litanApi, type LoanItem } from '../api';
import { LITAN_PATHS } from '../paths';
import type { LitanPageProps } from '../space/with-space';
import { formatDate, formatPerson, LOAN_STATUS_LABELS } from '../ui/labels';

export function LoansPage({ roles }: LitanPageProps) {
  const canValidate = roles.includes('administration') || roles.includes('department-head');
  const [items, setItems] = useState<LoanItem[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await litanApi.listLoans(statusFilter || undefined);
    setItems(res.items);
    setError(null);
  }, [statusFilter]);

  useEffect(() => {
    let active = true;
    litanApi
      .listLoans(statusFilter || undefined)
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Erreur lors du chargement des emprunts.');
      });
    return () => {
      active = false;
    };
  }, [statusFilter]);

  async function onApprove(id: string) {
    setError(null);
    setNotice(null);
    try {
      await litanApi.approveLoan(id);
      setNotice('Emprunt validé.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Validation impossible.');
    }
  }

  async function onReject(id: string) {
    const reason = window.prompt('Motif du refus (obligatoire) :');
    if (!reason || reason.trim().length < 3) return;
    setError(null);
    setNotice(null);
    try {
      await litanApi.rejectLoan(id, reason.trim());
      setNotice('Demande refusée.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Refus impossible.');
    }
  }

  async function onReturn(id: string, condition: 'GOOD' | 'BROKEN') {
    setError(null);
    setNotice(null);
    try {
      await litanApi.returnLoan(id, condition);
      setNotice(
        condition === 'GOOD'
          ? 'Retour enregistré — matériel remis disponible.'
          : 'Retour en panne enregistré — intervention ouverte.',
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Retour impossible.');
    }
  }

  return (
    <>
      <PageHeader
        title="Emprunts de matériel"
        description="Suivi des demandes d'emprunt, validation par le responsable et enregistrement des retours."
        actions={
          <select
            aria-label="Filtrer par statut"
            className="ds-field__input"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">Tous les statuts</option>
            {Object.entries(LOAN_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        }
      />

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <DataTable
        caption="Liste des emprunts"
        hideCaption
        rows={items}
        getRowKey={(row) => row.id}
        emptyMessage="Aucun emprunt à afficher."
        columns={[
          {
            key: 'equipment',
            header: 'Matériel',
            render: (row) => (
              <a href={LITAN_PATHS.equipmentDetail(row.equipment.id)}>
                {row.equipment.reference} — {row.equipment.designation}
              </a>
            ),
          },
          {
            key: 'requester',
            header: 'Demandeur',
            render: (row) => formatPerson(row.requester, row.requesterPersonId),
          },
          {
            key: 'period',
            header: 'Période',
            render: (row) => `${formatDate(row.startDate)} → ${formatDate(row.endDate)}`,
          },
          {
            key: 'status',
            header: 'Statut',
            render: (row) =>
              row.rejectReason
                ? `${LOAN_STATUS_LABELS[row.status] ?? row.status} (${row.rejectReason})`
                : (LOAN_STATUS_LABELS[row.status] ?? row.status),
          },
          ...(canValidate
            ? [
                {
                  key: 'actions',
                  header: 'Actions',
                  render: (row: LoanItem) => (
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      {row.status === 'PENDING' && (
                        <>
                          <Button size="sm" onClick={() => onApprove(row.id)}>
                            Valider
                          </Button>
                          <Button size="sm" variant="danger" onClick={() => onReject(row.id)}>
                            Refuser
                          </Button>
                        </>
                      )}
                      {row.status === 'APPROVED' && (
                        <>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => onReturn(row.id, 'GOOD')}
                          >
                            Retour OK
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => onReturn(row.id, 'BROKEN')}
                          >
                            Retour en panne
                          </Button>
                        </>
                      )}
                    </div>
                  ),
                },
              ]
            : []),
        ]}
      />
    </>
  );
}
