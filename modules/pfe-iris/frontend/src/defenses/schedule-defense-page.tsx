'use client';

import { useState, type FormEvent } from 'react';
import {
  Alert,
  Button,
  PageHeader,
  TextField,
  apiSend,
  type ModulePageProps,
} from '@estin/shell-ui';
import { DOCUMENT_TYPE_LABELS } from '../dossiers/labels';
import { extractFieldErrors, getErrorMessage, type FieldErrors } from '../lib/api-errors';
import { isAdmin, useIdentity } from '../lib/use-identity';
import { subjectsNavItems } from '../subjects/subject-list-page';
import { ModuleNav } from '../ui/module-nav';
import { ErrorState, ForbiddenState, LoadingState } from '../ui/page-states';
import styles from '../ui/ui.module.css';
import { toIsoOrEmpty } from './labels';
import type { Defense, DefenseCheckResponse } from './types';

export function ScheduleDefensePage({ params }: ModulePageProps) {
  const assignmentId = params['id'] ?? '';
  const identity = useIdentity();
  const [roomId, setRoomId] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [presidentId, setPresidentId] = useState('');
  const [memberTwoId, setMemberTwoId] = useState('');
  const [memberThreeId, setMemberThreeId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [checkResult, setCheckResult] = useState<DefenseCheckResponse | null>(null);
  const [scheduled, setScheduled] = useState<Defense | null>(null);

  const buildPayload = () => ({
    assignmentId,
    roomId: roomId.trim(),
    startsAt: toIsoOrEmpty(startsAt),
    endsAt: toIsoOrEmpty(endsAt),
    jury: [
      { teacherId: presidentId.trim(), isPresident: true },
      { teacherId: memberTwoId.trim(), isPresident: false },
      { teacherId: memberThreeId.trim(), isPresident: false },
    ],
  });

  const handleCheck = async () => {
    setSubmitting(true);
    setError(null);
    setFieldErrors({});
    setCheckResult(null);
    try {
      const res = await apiSend<DefenseCheckResponse>(
        'POST',
        '/api/v1/pfe-iris/defenses/checks',
        buildPayload(),
      );
      setCheckResult(res);
    } catch (err: unknown) {
      setFieldErrors(extractFieldErrors(err));
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    setFieldErrors({});
    try {
      const defense = await apiSend<Defense>('POST', '/api/v1/pfe-iris/defenses', buildPayload());
      setScheduled(defense);
    } catch (err: unknown) {
      setFieldErrors(extractFieldErrors(err));
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (identity.kind === 'loading') {
    return (
      <>
        <PageHeader title="Programmer une soutenance" />
        <LoadingState />
      </>
    );
  }
  if (identity.kind === 'error') {
    return (
      <>
        <PageHeader title="Programmer une soutenance" />
        <ErrorState message={identity.message} />
      </>
    );
  }
  if (!isAdmin(identity.user)) {
    return (
      <>
        <ModuleNav items={subjectsNavItems(identity.user, '')} />
        <PageHeader title="Programmer une soutenance" />
        <ForbiddenState message="Seule l'administration peut programmer une soutenance." />
      </>
    );
  }

  return (
    <>
      <ModuleNav items={subjectsNavItems(identity.user, 'soutenances')} />
      <PageHeader
        title="Programmer une soutenance"
        description={`Affectation : ${assignmentId}. Les données saisies sont conservées en cas d'erreur ou de conflit.`}
        actions={
          <a className="ds-button ds-button--secondary" href="/pfe-iris/soutenances">
            Retour aux soutenances
          </a>
        }
      />

      {scheduled ? (
        <Alert tone="success" title="Soutenance programmée">
          <p>
            La soutenance a été enregistrée pour la salle {scheduled.roomId}.{' '}
            <a href={`/pfe-iris/soutenances/${scheduled.id}`}>Ouvrir la fiche de soutenance</a>
          </p>
        </Alert>
      ) : (
        <form className={styles['form']} onSubmit={(e) => void handleSubmit(e)} noValidate>
          {error && (
            <Alert tone="error" title="Programmation impossible">
              {error}
            </Alert>
          )}

          {checkResult && (
            <Alert
              tone={checkResult.ok ? 'success' : 'warning'}
              title={
                checkResult.ok
                  ? 'Aucun conflit détecté'
                  : 'Prérequis manquants ou conflits détectés'
              }
            >
              {checkResult.missingDocuments.length > 0 && (
                <p>
                  Pièces manquantes :{' '}
                  {checkResult.missingDocuments.map((d) => DOCUMENT_TYPE_LABELS[d]).join(', ')}.
                </p>
              )}
              {checkResult.conflicts.length > 0 && (
                <ul>
                  {checkResult.conflicts.map((c, idx) => (
                    <li key={`${c.kind}-${c.targetId}-${idx}`}>{c.message}</li>
                  ))}
                </ul>
              )}
            </Alert>
          )}

          <div className={styles['formGrid']}>
            <TextField
              label="Identifiant de la salle (P2)"
              name="roomId"
              required
              placeholder="Ex. sal-c101"
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
              error={fieldErrors['roomId']}
            />
            <TextField
              label="Début"
              name="startsAt"
              type="datetime-local"
              required
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              error={fieldErrors['startsAt']}
            />
            <TextField
              label="Fin"
              name="endsAt"
              type="datetime-local"
              required
              value={endsAt}
              onChange={(e) => setEndsAt(e.target.value)}
              error={fieldErrors['endsAt']}
            />
          </div>

          <h2 className={styles['sectionTitle']}>Composition du jury (3 enseignants distincts)</h2>
          <div className={styles['formGrid']}>
            <TextField
              label="Président du jury"
              name="jury[0].teacherId"
              required
              placeholder="Ex. ens-0001"
              value={presidentId}
              onChange={(e) => setPresidentId(e.target.value)}
              error={fieldErrors['jury[0].teacherId'] ?? fieldErrors['jury']}
            />
            <TextField
              label="Membre du jury 2"
              name="jury[1].teacherId"
              required
              placeholder="Ex. ens-0009"
              value={memberTwoId}
              onChange={(e) => setMemberTwoId(e.target.value)}
              error={fieldErrors['jury[1].teacherId']}
            />
            <TextField
              label="Membre du jury 3"
              name="jury[2].teacherId"
              required
              placeholder="Ex. ens-0010"
              value={memberThreeId}
              onChange={(e) => setMemberThreeId(e.target.value)}
              error={fieldErrors['jury[2].teacherId']}
            />
          </div>

          <div className={styles['actions']}>
            <Button type="submit" loading={submitting}>
              Programmer la soutenance
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={submitting}
              onClick={() => void handleCheck()}
            >
              Vérifier les conflits
            </Button>
          </div>
        </form>
      )}
    </>
  );
}
