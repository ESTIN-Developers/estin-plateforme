'use client';

import { useState } from 'react';
import {
  Alert,
  Button,
  DataTable,
  PageHeader,
  apiSend,
  type ApiClientError,
} from '@estin/shell-ui';
import { countOf } from '../lib/format';
import { apiPath, pagePath } from '../lib/paths';
import { isAdmin, type Session } from '../lib/session';
import { toApiError } from '../lib/use-api';
import { useNames } from '../lib/use-names';
import { useSubmit, type Submission } from '../lib/use-submit';
import { Checkbox } from '../ui/checkbox';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { Screen } from '../ui/screen';
import styles from '../ui/ui.module.css';
import { useNotice } from '../ui/use-notice';
import { ROLE_LABELS, juryOf, slotTime } from './labels';
import { SchedulingError } from './scheduling-error';
import type { Defense, DefenseProposal, ProposedDefense, UnplacedReason } from './types';

const UNPLACED: Record<UnplacedReason, { text: string; byHand: boolean }> = {
  file_incomplete: { text: 'Le dossier est incomplet.', byHand: false },
  defense_exists: { text: 'Une soutenance est déjà programmée.', byHand: false },
  no_slot: {
    text: 'Aucune plage à venir où l’étudiant et l’encadrant sont libres. Ouvrez d’autres plages.',
    byHand: true,
  },
  not_enough_examiners: {
    text: 'Aucune de ces plages n’a deux examinateurs libres. Ouvrez d’autres plages.',
    byHand: true,
  },
};

/** Résultat de la programmation d'une ligne. */
type Outcome = { defenseId: string } | { error: ApiClientError };

const isScheduled = (outcome: Outcome | undefined) =>
  outcome !== undefined && 'defenseId' in outcome;

const schedule = ({ assignmentId, slot, examiners }: ProposedDefense): Promise<Outcome> =>
  apiSend<Defense>('POST', apiPath('/defenses'), {
    assignmentId,
    slotId: slot.id,
    examiners,
  }).then(
    (defense) => ({ defenseId: defense.id }),
    (failure: unknown) => ({ error: toApiError(failure) }),
  );

function summaryOf(scheduled: number, failed: number): string {
  const done = `${countOf(scheduled, 'soutenance programmée', 'soutenances programmées')}.`;
  if (failed === 0) return done;
  return `${done} ${countOf(failed, 'ligne a échoué', 'lignes ont échoué')} : la raison est dans le tableau.`;
}

function Result({ session, outcome }: { session: Session; outcome: Outcome | undefined }) {
  if (!outcome) return null;
  if ('error' in outcome) return <SchedulingError session={session} error={outcome.error} />;
  return <a href={pagePath(`/soutenances/${outcome.defenseId}`)}>Programmée : voir</a>;
}

function Lines({
  session,
  proposal: { proposals, unplaced },
  scheduling,
}: {
  session: Session;
  proposal: DefenseProposal;
  scheduling: Submission;
}) {
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set());
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
  const [confirming, setConfirming] = useState(false);
  const { notice, announce, clearNotice } = useNotice();
  const name = useNames(session, [
    ...proposals.flatMap((line) => [
      line.studentId,
      line.slot.roomId,
      ...juryOf(line).map((seat) => seat.teacherId),
    ]),
    ...unplaced.map((file) => file.studentId),
  ]);
  const kept = proposals.filter(
    (line) => !excluded.has(line.assignmentId) && !isScheduled(outcomes[line.assignmentId]),
  );
  const count = countOf(kept.length, 'soutenance');

  const keep = (id: string, wanted: boolean) =>
    setExcluded((previous) => {
      const next = new Set(previous);
      if (wanted) next.delete(id);
      else next.add(id);
      return next;
    });

  // Une ligne après l'autre : un échec n'arrête pas les suivantes.
  const scheduleKept = () => {
    setConfirming(false);
    clearNotice();
    void scheduling.run(
      async () => {
        const results: Outcome[] = [];
        for (const line of kept) {
          const outcome = await schedule(line);
          results.push(outcome);
          setOutcomes((previous) => ({ ...previous, [line.assignmentId]: outcome }));
        }
        return results;
      },
      (results) => {
        const scheduled = results.filter(isScheduled).length;
        const failed = results.length - scheduled;
        announce(summaryOf(scheduled, failed), failed > 0 ? 'warning' : 'success');
      },
    );
  };

  return (
    <>
      {notice}
      {proposals.length > 0 && (
        <div className={styles.section}>
          <DataTable
            caption="Soutenances proposées"
            rows={proposals}
            getRowKey={(line) => line.assignmentId}
            columns={[
              {
                key: 'keep',
                header: 'Retenir',
                render: (line) => (
                  <Checkbox
                    label="Retenir"
                    name="keep"
                    aria-label={`Retenir la soutenance de ${name(line.studentId)}`}
                    checked={!excluded.has(line.assignmentId)}
                    disabled={scheduling.pending || isScheduled(outcomes[line.assignmentId])}
                    onChange={(event) => keep(line.assignmentId, event.target.checked)}
                  />
                ),
              },
              {
                key: 'slot',
                header: 'Plage et salle',
                render: (line) => `${slotTime(line.slot)}, ${name(line.slot.roomId)}`,
              },
              {
                key: 'studentId',
                header: 'Étudiant et sujet',
                render: (line) => (
                  <>
                    {name(line.studentId)}
                    <p className={styles.muted}>{line.subjectTitle}</p>
                  </>
                ),
              },
              {
                key: 'examiners',
                header: 'Jury',
                render: (line) =>
                  juryOf(line).map((seat) => (
                    <p key={seat.teacherId} className={styles.text}>
                      {name(seat.teacherId)} ({ROLE_LABELS[seat.role].toLowerCase()})
                    </p>
                  )),
              },
              ...(Object.keys(outcomes).length > 0
                ? [
                    {
                      key: 'result',
                      header: 'Résultat',
                      render: (line: ProposedDefense) => (
                        <Result session={session} outcome={outcomes[line.assignmentId]} />
                      ),
                    },
                  ]
                : []),
            ]}
          />
          <p>
            <Button
              loading={scheduling.pending}
              disabled={kept.length === 0}
              onClick={() => setConfirming(true)}
            >
              Programmer {count}
            </Button>
          </p>
        </div>
      )}
      {proposals.length === 0 && (
        <Alert>
          {unplaced.length > 0
            ? 'Aucune soutenance n’a pu être proposée : voir la raison de chaque dossier.'
            : 'Aucun dossier complet n’attend de soutenance.'}
        </Alert>
      )}
      {unplaced.length > 0 && (
        <section className={styles.section}>
          <h2>Dossiers non placés</h2>
          <ul className={styles.list}>
            {unplaced.map((file) => (
              <li key={file.assignmentId}>
                <p className={styles.text}>
                  <a href={pagePath(`/dossiers/${file.assignmentId}`)}>{name(file.studentId)}</a>,{' '}
                  {file.subjectTitle}
                </p>
                <p className={styles.muted}>{UNPLACED[file.reason].text}</p>
                {UNPLACED[file.reason].byHand && (
                  <a
                    href={pagePath(`/soutenances/programmer/${file.assignmentId}`)}
                    aria-label={`Programmer à la main la soutenance de ${name(file.studentId)}`}
                  >
                    Programmer à la main
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <ConfirmDialog
        open={confirming}
        title={`Programmer ${count} ?`}
        confirmLabel="Programmer"
        submission={scheduling}
        onConfirm={scheduleKept}
        onClose={() => setConfirming(false)}
      >
        <p>Les convocations sont envoyées aux étudiants et aux jurys.</p>
      </ConfirmDialog>
    </>
  );
}

function Proposal({ session }: { session: Session }) {
  const request = useSubmit();
  // Ici pour bloquer une nouvelle proposition tant que des lignes se programment.
  const scheduling = useSubmit();
  const [answer, setAnswer] = useState<{ proposal: DefenseProposal; number: number }>();

  const ask = () =>
    void request.run(
      () => apiSend<DefenseProposal>('POST', apiPath('/defenses/proposal')),
      (proposal) => setAnswer((previous) => ({ proposal, number: (previous?.number ?? 0) + 1 })),
    );

  return (
    <>
      <p>
        <a href={pagePath('/soutenances')}>Retour aux soutenances</a>
      </p>
      <PageHeader
        title="Proposition de planning"
        description="Une plage et un jury pour chaque dossier complet. Rien n’est enregistré avant que vous programmiez."
        actions={
          <Button
            variant={answer ? 'secondary' : 'primary'}
            loading={request.pending}
            disabled={scheduling.pending}
            onClick={ask}
          >
            {answer ? 'Proposer à nouveau' : 'Proposer un planning'}
          </Button>
        }
      />
      {request.error && <Alert tone="error">{request.error.message}</Alert>}
      {answer && (
        <Lines
          key={answer.number}
          session={session}
          proposal={answer.proposal}
          scheduling={scheduling}
        />
      )}
    </>
  );
}

export function ProposalPage() {
  return (
    <Screen section="/soutenances" allow={isAdmin}>
      {(session) => <Proposal session={session} />}
    </Screen>
  );
}
