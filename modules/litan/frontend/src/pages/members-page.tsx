'use client';

import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, DataTable, PageHeader, TextField } from '@estin/shell-ui';
import { litanApi, type LabMemberItem, type PersonRef, type RefItem } from '../api';
import { formatPerson, LITAN_ROLE_LABELS } from '../ui/labels';

export function MembersPage() {
  const [members, setMembers] = useState<LabMemberItem[]>([]);
  const [teams, setTeams] = useState<RefItem[]>([]);
  const [directory, setDirectory] = useState<PersonRef[]>([]);
  const [searchQ, setSearchQ] = useState('');
  const [personId, setPersonId] = useState('');
  const [role, setRole] = useState('MEMBER');
  const [teamId, setTeamId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [m, t] = await Promise.all([litanApi.listMembers(), litanApi.listReferential('teams')]);
    setMembers(m.items);
    setTeams(t.items);
    setError(null);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([litanApi.listMembers(), litanApi.listReferential('teams')])
      .then(([m, t]) => {
        if (!active) return;
        setMembers(m.items);
        setTeams(t.items);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Erreur lors du chargement des membres.');
      });
    return () => {
      active = false;
    };
  }, []);

  async function onUpsert(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await litanApi.upsertMember({
        personId: personId.trim(),
        role,
        teamId: teamId || null,
      });
      setPersonId('');
      setNotice('Membre du laboratoire enregistré.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    }
  }

  async function onToggleActive(member: LabMemberItem) {
    setError(null);
    setNotice(null);
    try {
      await litanApi.updateMember(member.personId, { isActive: !member.isActive });
      setNotice(`Statut mis à jour pour ${member.personId}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Modification refusée.');
    }
  }

  async function onSearchDirectory(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await litanApi.searchDirectory(searchQ);
      setDirectory(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Annuaire P2 indisponible.');
    }
  }

  return (
    <>
      <PageHeader
        title="Membres et équipes du laboratoire"
        description="Rôles locaux LITAN et affectations d'équipe liés aux identifiants ESTIN (P1/P2). Aucun mot de passe local."
      />

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <form
        onSubmit={onUpsert}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '0.75rem',
          alignItems: 'end',
          marginBottom: '1.25rem',
          padding: '1rem',
          border: '1px solid #e2e8f0',
          borderRadius: '0.5rem',
        }}
      >
        <TextField
          label="Identifiant ESTIN (personId)"
          name="personId"
          required
          value={personId}
          onChange={(e) => setPersonId(e.target.value)}
          placeholder="Ex. ens-0010, etu-0083"
        />
        <div className="ds-field">
          <label className="ds-field__label" htmlFor="member-role">
            Rôle LITAN
          </label>
          <select
            id="member-role"
            className="ds-field__input"
            value={role}
            onChange={(e) => setRole(e.target.value)}
          >
            {Object.entries(LITAN_ROLE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div className="ds-field">
          <label className="ds-field__label" htmlFor="member-team">
            Équipe
          </label>
          <select
            id="member-team"
            className="ds-field__input"
            value={teamId}
            onChange={(e) => setTeamId(e.target.value)}
          >
            <option value="">Aucune</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit">Enregistrer</Button>
      </form>

      <DataTable
        caption="Membres du laboratoire LITAN"
        hideCaption
        rows={members}
        getRowKey={(row) => row.personId}
        emptyMessage="Aucun membre configuré."
        columns={[
          {
            key: 'person',
            header: 'Personne (P2)',
            render: (row) => formatPerson(row.person, row.personId),
          },
          {
            key: 'role',
            header: 'Rôle LITAN',
            render: (row) => LITAN_ROLE_LABELS[row.role] ?? row.role,
          },
          { key: 'team', header: 'Équipe', render: (row) => row.team?.name ?? '—' },
          {
            key: 'isActive',
            header: 'Statut',
            render: (row) => (row.isActive ? 'Actif' : 'Désactivé'),
          },
          {
            key: 'actions',
            header: 'Actions',
            render: (row) => (
              <Button size="sm" variant="secondary" onClick={() => onToggleActive(row)}>
                {row.isActive ? 'Désactiver' : 'Réactiver'}
              </Button>
            ),
          },
        ]}
      />

      <section style={{ marginTop: '1.5rem' }}>
        <h2>Rechercher dans l&apos;annuaire ESTIN (P2)</h2>
        <form
          onSubmit={onSearchDirectory}
          style={{ display: 'flex', gap: '0.5rem', alignItems: 'end', marginBottom: '0.75rem' }}
        >
          <TextField
            label="Nom ou identifiant"
            name="dirQuery"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Ex. ens-, etu-…"
          />
          <Button type="submit" variant="secondary">
            Rechercher
          </Button>
        </form>
        {directory.length > 0 && (
          <DataTable
            caption="Résultats annuaire P2"
            hideCaption
            rows={directory}
            getRowKey={(row) => row.id}
            columns={[
              { key: 'id', header: 'Identifiant' },
              { key: 'fullName', header: 'Nom', render: (row) => row.fullName ?? '—' },
              { key: 'kind', header: 'Profil' },
              {
                key: 'pick',
                header: 'Action',
                render: (row) => (
                  <Button size="sm" variant="secondary" onClick={() => setPersonId(row.id)}>
                    Sélectionner
                  </Button>
                ),
              },
            ]}
          />
        )}
      </section>
    </>
  );
}
