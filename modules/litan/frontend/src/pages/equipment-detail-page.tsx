'use client';

import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, DataTable, PageHeader, TextField } from '@estin/shell-ui';
import { litanApi, type EquipmentHistoryResponse, type EquipmentItem, type RefItem } from '../api';
import { LITAN_PATHS } from '../paths';
import type { LitanPageProps } from '../space/with-space';
import { EQUIPMENT_STATUS_LABELS, formatDate, formatDateTime, formatPerson } from '../ui/labels';

export function EquipmentDetailPage({ params, roles }: LitanPageProps) {
  const id = params['id'] ?? '';
  const isAdmin = roles.includes('administration');

  const [item, setItem] = useState<EquipmentItem | null>(null);
  const [history, setHistory] = useState<EquipmentHistoryResponse['entries']>([]);
  const [teams, setTeams] = useState<RefItem[]>([]);
  const [qr, setQr] = useState<{ url: string; svg: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Formulaires d'action
  const [loanStart, setLoanStart] = useState('');
  const [loanEnd, setLoanEnd] = useState('');
  const [failureDesc, setFailureDesc] = useState('');
  const [assignPersonId, setAssignPersonId] = useState('');
  const [assignTeamId, setAssignTeamId] = useState('');

  const load = useCallback(async () => {
    if (!id) return;
    const [eq, hist] = await Promise.all([
      litanApi.getEquipment(id),
      litanApi.getEquipmentHistory(id).catch(() => ({ entries: [] })),
    ]);
    setItem(eq);
    setHistory(hist.entries);
    setError(null);
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    Promise.all([
      litanApi.getEquipment(id),
      litanApi.getEquipmentHistory(id).catch(() => ({ entries: [] })),
    ])
      .then(([eq, hist]) => {
        if (!active) return;
        setItem(eq);
        setHistory(hist.entries);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Matériel introuvable.');
      });
    if (isAdmin) {
      void litanApi
        .listReferential('teams')
        .then((r) => setTeams(r.items))
        .catch(() => undefined);
    }
    return () => {
      active = false;
    };
  }, [id, isAdmin]);

  async function onLoanRequest(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await litanApi.createLoan({ equipmentId: id, startDate: loanStart, endDate: loanEnd });
      setNotice("Demande d'emprunt enregistrée.");
      setLoanStart('');
      setLoanEnd('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors de la demande d'emprunt.");
    }
  }

  async function onReportFailure(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await litanApi.reportFailure({ equipmentId: id, description: failureDesc });
      setNotice('Panne signalée. Le matériel est passé en état « En panne ».');
      setFailureDesc('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors du signalement.');
    }
  }

  async function onAssign(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await litanApi.assignEquipment(id, {
        personId: assignPersonId.trim() || null,
        teamId: assignTeamId || null,
      });
      setNotice('Affectation mise à jour.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors de l'affectation.");
    }
  }

  async function onArchiveToggle() {
    if (!item) return;
    setError(null);
    setNotice(null);
    try {
      if (item.isArchived) {
        await litanApi.restoreEquipment(id);
        setNotice('Matériel restauré.');
      } else {
        await litanApi.archiveEquipment(id);
        setNotice('Matériel archivé.');
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action impossible.');
    }
  }

  async function onLoadQr() {
    setError(null);
    try {
      const res = await litanApi.getEquipmentQr(id);
      setQr({ url: res.url, svg: res.svg });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de générer le QR code.');
    }
  }

  if (!item && !error) return <p>Chargement de la fiche matériel…</p>;

  return (
    <>
      <PageHeader
        title={item ? `${item.reference} — ${item.designation}` : 'Fiche matériel'}
        description={
          item
            ? `État : ${EQUIPMENT_STATUS_LABELS[item.status] ?? item.status} · Catégorie : ${item.category.name}`
            : undefined
        }
        actions={
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <a className="ds-button ds-button--secondary" href={LITAN_PATHS.catalogue}>
              Catalogue
            </a>
            {isAdmin && item && (
              <>
                <Button variant="secondary" onClick={onLoadQr}>
                  Étiquette QR
                </Button>
                <a
                  className="ds-button ds-button--secondary"
                  href={`/api/v1/litan/equipment/${item.id}/history/export?format=pdf`}
                >
                  Historique PDF
                </a>
                <Button variant="danger" onClick={onArchiveToggle}>
                  {item.isArchived ? 'Restaurer' : 'Archiver'}
                </Button>
              </>
            )}
          </div>
        }
      />

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      {item && (
        <div style={{ display: 'grid', gap: '1.5rem' }}>
          <section
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '0.75rem',
            }}
          >
            <div>
              <strong>Emplacement :</strong> {item.location?.name ?? '—'}
            </div>
            <div>
              <strong>Fournisseur :</strong> {item.supplier?.name ?? '—'}
            </div>
            <div>
              <strong>Acquisition :</strong> {formatDate(item.acquisitionDate)}
            </div>
            <div>
              <strong>Détenteur :</strong>{' '}
              {item.currentPersonId
                ? formatPerson(item.currentPerson, item.currentPersonId)
                : (item.assignedTeam?.name ?? '—')}
            </div>
            {item.notes && (
              <div>
                <strong>Notes :</strong> {item.notes}
              </div>
            )}
          </section>

          {qr && (
            <section
              style={{
                border: '1px solid #cbd5e1',
                padding: '1rem',
                borderRadius: '0.5rem',
                maxWidth: '20rem',
              }}
            >
              <h3>Étiquette QR — {item.reference}</h3>
              <div dangerouslySetInnerHTML={{ __html: qr.svg }} />
              <p style={{ fontSize: '0.8rem', wordBreak: 'break-all' }}>{qr.url}</p>
              <Button variant="secondary" size="sm" onClick={() => window.print()}>
                Imprimer
              </Button>
            </section>
          )}

          {!item.isArchived && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                gap: '1.25rem',
              }}
            >
              <form
                onSubmit={onLoanRequest}
                style={{
                  display: 'grid',
                  gap: '0.75rem',
                  border: '1px solid #e2e8f0',
                  padding: '1rem',
                  borderRadius: '0.5rem',
                }}
              >
                <h3>Demander un emprunt</h3>
                <TextField
                  label="Date de début"
                  name="loanStart"
                  type="date"
                  required
                  value={loanStart}
                  onChange={(e) => setLoanStart(e.target.value)}
                />
                <TextField
                  label="Date de fin"
                  name="loanEnd"
                  type="date"
                  required
                  value={loanEnd}
                  onChange={(e) => setLoanEnd(e.target.value)}
                />
                <Button type="submit">Demander l&apos;emprunt</Button>
              </form>

              <form
                onSubmit={onReportFailure}
                style={{
                  display: 'grid',
                  gap: '0.75rem',
                  border: '1px solid #e2e8f0',
                  padding: '1rem',
                  borderRadius: '0.5rem',
                }}
              >
                <h3>Signaler une panne</h3>
                <TextField
                  label="Description de la panne"
                  name="failureDesc"
                  required
                  value={failureDesc}
                  onChange={(e) => setFailureDesc(e.target.value)}
                  placeholder="Décrivez le symptôme constaté…"
                />
                <Button type="submit" variant="danger">
                  Signaler la panne
                </Button>
              </form>

              {isAdmin && (
                <form
                  onSubmit={onAssign}
                  style={{
                    display: 'grid',
                    gap: '0.75rem',
                    border: '1px solid #e2e8f0',
                    padding: '1rem',
                    borderRadius: '0.5rem',
                  }}
                >
                  <h3>Affectation durable</h3>
                  <TextField
                    label="Identifiant ESTIN (personne)"
                    name="assignPersonId"
                    value={assignPersonId}
                    onChange={(e) => setAssignPersonId(e.target.value)}
                    placeholder="Ex. ens-0010 (laisser vide pour libérer)"
                  />
                  <div className="ds-field">
                    <label className="ds-field__label" htmlFor="assign-team">
                      Ou équipe du labo
                    </label>
                    <select
                      id="assign-team"
                      className="ds-field__input"
                      value={assignTeamId}
                      onChange={(e) => setAssignTeamId(e.target.value)}
                    >
                      <option value="">Aucune</option>
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <Button type="submit" variant="secondary">
                    Mettre à jour l&apos;affectation
                  </Button>
                </form>
              )}
            </div>
          )}

          <section>
            <h2>Historique des mouvements</h2>
            <DataTable
              caption="Historique du matériel"
              hideCaption
              rows={history}
              getRowKey={(row) => row.id}
              emptyMessage="Aucun événement enregistré."
              columns={[
                { key: 'date', header: 'Date', render: (row) => formatDateTime(row.date) },
                { key: 'kind', header: 'Type' },
                { key: 'action', header: 'Action' },
                { key: 'actor', header: 'Acteur', render: (row) => formatPerson(row.actor) },
              ]}
            />
          </section>
        </div>
      )}
    </>
  );
}
