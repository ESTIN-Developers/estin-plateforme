'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Button, DataTable, PageHeader, TextField, apiGet, apiSend } from '@estin/shell-ui';
import { extractFieldErrors, getErrorMessage, type FieldErrors } from '../lib/api-errors';
import { formatDateTime } from '../lib/format';
import { isAdmin, useIdentity } from '../lib/use-identity';
import { subjectsNavItems } from '../subjects/subject-list-page';
import { Badge } from '../ui/badge';
import { ModuleNav } from '../ui/module-nav';
import { ErrorState, ForbiddenState, LoadingState } from '../ui/page-states';
import styles from '../ui/ui.module.css';
import { toIsoOrEmpty } from './labels';
import type {
  TeacherEligibility,
  TeacherUnavailability,
  TimeSlot,
  TimeSlotListResponse,
} from './types';

export function PlanningSectionsView({
  slots,
  eligibilities,
  unavailabilities,
  onToggleEligibility,
}: {
  slots: TimeSlot[];
  eligibilities: TeacherEligibility[];
  unavailabilities: TeacherUnavailability[];
  onToggleEligibility?: (entry: TeacherEligibility) => void;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ds-space-6)' }}>
      <section className={styles['section']}>
        <h2 className={styles['sectionTitle']}>Créneaux de soutenance</h2>
        <DataTable<TimeSlot>
          caption="Créneaux enregistrés"
          rows={slots}
          getRowKey={(row) => row.id}
          emptyMessage="Aucun créneau configuré."
          columns={[
            { key: 'label', header: 'Libellé' },
            { key: 'startsAt', header: 'Début', render: (row) => formatDateTime(row.startsAt) },
            { key: 'endsAt', header: 'Fin', render: (row) => formatDateTime(row.endsAt) },
            {
              key: 'active',
              header: 'État',
              render: (row) => (
                <Badge tone={row.active ? 'success' : 'neutral'}>
                  {row.active ? 'Actif' : 'Inactif'}
                </Badge>
              ),
            },
          ]}
        />
      </section>

      <section className={styles['section']}>
        <h2 className={styles['sectionTitle']}>Éligibilité jury des enseignants</h2>
        <DataTable<TeacherEligibility>
          caption="Éligibilité jury"
          rows={eligibilities}
          getRowKey={(row) => row.teacherId}
          emptyMessage="Aucun enseignant enregistré (tous non éligibles par défaut)."
          columns={[
            { key: 'teacherId', header: 'Enseignant' },
            {
              key: 'eligible',
              header: 'Statut',
              render: (row) => (
                <Badge tone={row.eligible ? 'success' : 'neutral'}>
                  {row.eligible ? 'Éligible' : 'Non éligible'}
                </Badge>
              ),
            },
            {
              key: 'actions',
              header: 'Action',
              render: (row) =>
                onToggleEligibility ? (
                  <Button variant="secondary" size="sm" onClick={() => onToggleEligibility(row)}>
                    {row.eligible ? 'Désactiver' : 'Activer'}
                  </Button>
                ) : null,
            },
          ]}
        />
      </section>

      <section className={styles['section']}>
        <h2 className={styles['sectionTitle']}>Indisponibilités enseignants</h2>
        <DataTable<TeacherUnavailability>
          caption="Indisponibilités enregistrées"
          rows={unavailabilities}
          getRowKey={(row) => row.id}
          emptyMessage="Aucune indisponibilité déclarée."
          columns={[
            { key: 'teacherId', header: 'Enseignant' },
            { key: 'startsAt', header: 'Début', render: (row) => formatDateTime(row.startsAt) },
            { key: 'endsAt', header: 'Fin', render: (row) => formatDateTime(row.endsAt) },
            { key: 'reason', header: 'Motif', render: (row) => row.reason ?? '—' },
          ]}
        />
      </section>
    </div>
  );
}

export function PlanningPage() {
  const identity = useIdentity();
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadState, setLoadState] = useState<
    | { kind: 'loading' }
    | {
        kind: 'ready';
        slots: TimeSlot[];
        eligibilities: TeacherEligibility[];
        unavailabilities: TeacherUnavailability[];
      }
    | { kind: 'error'; message: string }
  >({ kind: 'loading' });

  const [slotLabel, setSlotLabel] = useState('');
  const [slotStart, setSlotStart] = useState('');
  const [slotEnd, setSlotEnd] = useState('');
  const [eligTeacherId, setEligTeacherId] = useState('');
  const [unavTeacherId, setUnavTeacherId] = useState('');
  const [unavStart, setUnavStart] = useState('');
  const [unavEnd, setUnavEnd] = useState('');
  const [unavReason, setUnavReason] = useState('');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; message: string } | null>(
    null,
  );
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const user = identity.kind === 'ready' ? identity.user : null;
  const admin = user ? isAdmin(user) : false;

  useEffect(() => {
    if (!user || !admin) return;
    let active = true;
    Promise.all([
      apiGet<TimeSlotListResponse>('/api/v1/pfe-iris/time-slots?pageSize=100'),
      apiGet<{ data: TeacherEligibility[] }>('/api/v1/pfe-iris/teacher-eligibilities'),
      apiGet<{ data: TeacherUnavailability[] }>('/api/v1/pfe-iris/teacher-unavailabilities'),
    ])
      .then(([slotsRes, eligRes, unavRes]) => {
        if (active) {
          setLoadState({
            kind: 'ready',
            slots: slotsRes.data,
            eligibilities: eligRes.data,
            unavailabilities: unavRes.data,
          });
        }
      })
      .catch((error: unknown) => {
        if (active) setLoadState({ kind: 'error', message: getErrorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [user, admin, refreshKey]);

  const handleAddSlot = async (event: FormEvent) => {
    event.preventDefault();
    setFeedback(null);
    setFieldErrors({});
    try {
      await apiSend<TimeSlot>('POST', '/api/v1/pfe-iris/time-slots', {
        label: slotLabel,
        startsAt: toIsoOrEmpty(slotStart),
        endsAt: toIsoOrEmpty(slotEnd),
        active: true,
      });
      setSlotLabel('');
      setSlotStart('');
      setSlotEnd('');
      setFeedback({ tone: 'success', message: 'Créneau ajouté.' });
      setRefreshKey((k) => k + 1);
    } catch (error: unknown) {
      setFieldErrors(extractFieldErrors(error));
      setFeedback({ tone: 'error', message: getErrorMessage(error) });
    }
  };

  const handleSetEligible = async (event: FormEvent) => {
    event.preventDefault();
    setFeedback(null);
    setFieldErrors({});
    try {
      await apiSend<TeacherEligibility>(
        'PUT',
        `/api/v1/pfe-iris/teacher-eligibilities/${encodeURIComponent(eligTeacherId.trim())}`,
        { eligible: true },
      );
      setEligTeacherId('');
      setFeedback({ tone: 'success', message: 'Éligibilité enregistrée.' });
      setRefreshKey((k) => k + 1);
    } catch (error: unknown) {
      setFieldErrors(extractFieldErrors(error));
      setFeedback({ tone: 'error', message: getErrorMessage(error) });
    }
  };

  const handleToggleEligibility = async (entry: TeacherEligibility) => {
    setFeedback(null);
    try {
      await apiSend<TeacherEligibility>(
        'PUT',
        `/api/v1/pfe-iris/teacher-eligibilities/${encodeURIComponent(entry.teacherId)}`,
        { eligible: !entry.eligible },
      );
      setFeedback({ tone: 'success', message: `Éligibilité mise à jour pour ${entry.teacherId}.` });
      setRefreshKey((k) => k + 1);
    } catch (error: unknown) {
      setFeedback({ tone: 'error', message: getErrorMessage(error) });
    }
  };

  const handleAddUnavailability = async (event: FormEvent) => {
    event.preventDefault();
    setFeedback(null);
    setFieldErrors({});
    try {
      await apiSend<TeacherUnavailability>('POST', '/api/v1/pfe-iris/teacher-unavailabilities', {
        teacherId: unavTeacherId,
        startsAt: toIsoOrEmpty(unavStart),
        endsAt: toIsoOrEmpty(unavEnd),
        reason: unavReason.trim() || null,
      });
      setUnavTeacherId('');
      setUnavStart('');
      setUnavEnd('');
      setUnavReason('');
      setFeedback({ tone: 'success', message: 'Indisponibilité ajoutée.' });
      setRefreshKey((k) => k + 1);
    } catch (error: unknown) {
      setFieldErrors(extractFieldErrors(error));
      setFeedback({ tone: 'error', message: getErrorMessage(error) });
    }
  };

  if (identity.kind === 'loading') {
    return (
      <>
        <PageHeader title="Planification" />
        <LoadingState />
      </>
    );
  }
  if (identity.kind === 'error') {
    return (
      <>
        <PageHeader title="Planification" />
        <ErrorState message={identity.message} />
      </>
    );
  }
  if (!admin) {
    return (
      <>
        <ModuleNav items={subjectsNavItems(identity.user, '')} />
        <PageHeader title="Planification" />
        <ForbiddenState message="Seule l'administration peut gérer la planification des soutenances." />
      </>
    );
  }

  return (
    <>
      <ModuleNav items={subjectsNavItems(identity.user, 'planification')} />
      <PageHeader
        title="Planification des soutenances"
        description="Gérez les créneaux, l'éligibilité jury et les indisponibilités des enseignants. Les salles sont lues depuis le référentiel P2."
      />

      {feedback && (
        <Alert tone={feedback.tone} title={feedback.tone === 'success' ? 'Enregistré' : 'Erreur'}>
          {feedback.message}
        </Alert>
      )}

      <div className={styles['cardGrid']} style={{ marginBottom: 'var(--ds-space-6)' }}>
        <form className={styles['section']} onSubmit={(e) => void handleAddSlot(e)} noValidate>
          <h2 className={styles['sectionTitle']}>Nouveau créneau</h2>
          <TextField
            label="Libellé"
            name="label"
            required
            value={slotLabel}
            onChange={(e) => setSlotLabel(e.target.value)}
            error={fieldErrors['label']}
          />
          <TextField
            label="Début"
            name="startsAt"
            type="datetime-local"
            required
            value={slotStart}
            onChange={(e) => setSlotStart(e.target.value)}
            error={fieldErrors['startsAt']}
          />
          <TextField
            label="Fin"
            name="endsAt"
            type="datetime-local"
            required
            value={slotEnd}
            onChange={(e) => setSlotEnd(e.target.value)}
            error={fieldErrors['endsAt']}
          />
          <Button type="submit">Ajouter le créneau</Button>
        </form>

        <form className={styles['section']} onSubmit={(e) => void handleSetEligible(e)} noValidate>
          <h2 className={styles['sectionTitle']}>Activer un membre de jury</h2>
          <TextField
            label="Identifiant enseignant"
            name="teacherId"
            required
            placeholder="Ex. ens-0009"
            value={eligTeacherId}
            onChange={(e) => setEligTeacherId(e.target.value)}
            error={fieldErrors['teacherId']}
          />
          <Button type="submit">Rendre éligible</Button>
        </form>

        <form
          className={styles['section']}
          onSubmit={(e) => void handleAddUnavailability(e)}
          noValidate
        >
          <h2 className={styles['sectionTitle']}>Nouvelle indisponibilité</h2>
          <TextField
            label="Identifiant enseignant"
            name="teacherId"
            required
            placeholder="Ex. ens-0009"
            value={unavTeacherId}
            onChange={(e) => setUnavTeacherId(e.target.value)}
          />
          <TextField
            label="Début"
            name="startsAt"
            type="datetime-local"
            required
            value={unavStart}
            onChange={(e) => setUnavStart(e.target.value)}
          />
          <TextField
            label="Fin"
            name="endsAt"
            type="datetime-local"
            required
            value={unavEnd}
            onChange={(e) => setUnavEnd(e.target.value)}
          />
          <TextField
            label="Motif (facultatif)"
            name="reason"
            value={unavReason}
            onChange={(e) => setUnavReason(e.target.value)}
          />
          <Button type="submit">Ajouter</Button>
        </form>
      </div>

      {loadState.kind === 'loading' && <LoadingState />}
      {loadState.kind === 'error' && <ErrorState message={loadState.message} />}
      {loadState.kind === 'ready' && (
        <PlanningSectionsView
          slots={loadState.slots}
          eligibilities={loadState.eligibilities}
          unavailabilities={loadState.unavailabilities}
          onToggleEligibility={(entry) => void handleToggleEligibility(entry)}
        />
      )}
    </>
  );
}
