'use client';

import { useCallback, useRef, useState, type FormEvent } from 'react';
import { Alert, Button, DataTable, PageHeader, TextField, type ModulePageProps } from '../../ui';
import {
  archiveDefense,
  cancelDefense,
  getDefense,
  getProject,
  type Defense,
  type Project,
} from '../../api';
import { JuryTable, decisionLabel, defenseWhen } from '../../components/defense-details';
import { DefenseReportForm } from '../../components/defense-report-form';
import { DocumentsTable } from '../../components/documents-table';
import { FormErrorAlert, LoadErrorAlert } from '../../components/error-alert';
import { NO_FORM_ERRORS, formErrors, type FormErrors } from '../../errors';
import {
  DEFENSE_STATUS_LABELS,
  EMPTY,
  authorLabel,
  formatNumber,
  nameLabel,
  personName,
} from '../../format';
import { navigateTo, useLocationSearch } from '../../navigation';
import { PATHS } from '../../paths';
import { settle, type Settled } from '../../settle';
import { useErrorFocus, useFocusWhen, useReturnFocus } from '../../submit-focus';
import { useApiData } from '../../use-api-data';

const REASON_MAX_LENGTH = 500;

/** Étudiant d'une soutenance dans les messages : son nom, sinon son identifiant. */
const studentOf = (defense: Defense) =>
  personName(defense.student) ?? defense.student?.id ?? "l'étudiant";

/**
 * Soutenance vue par la scolarité (`administration/soutenances/:ref`), de toute campagne : date,
 * jury, pièces du dossier, puis selon son état : déplacement ou annulation (à venir), dépôt du
 * rapport à la place du président (passée), archivage (rapport déposé). L'adresse peut porter la
 * confirmation d'une programmation (`?programmee=1`) ou d'un déplacement (`?deplacee=1`).
 */
export function AdminDefensePage({ params }: ModulePageProps) {
  const ref = params.ref ?? '';
  const load = useCallback(
    () =>
      getDefense(ref).then(async (defense) => ({
        defense,
        project: await settle(getProject(defense.projectId)),
        // Soutenance commencée : lu au chargement (jamais pendant le rendu).
        started: Date.parse(defense.start) <= Date.now(),
      })),
    [ref],
  );
  const { state, reload } = useApiData(load);
  const search = useLocationSearch();
  // Message de la dernière action réussie, effacé dès qu'une autre commence.
  const [done, setDone] = useState<string | null>(null);
  // Rapport déposé, dossier archivé : le bouton a disparu, le focus va au message (N-2).
  const doneRef = useRef<HTMLDivElement>(null);
  useFocusWhen(done, doneRef);

  const defense = state.status === 'ready' ? state.data.defense : null;
  const name = defense ? personName(defense.student) : null;
  const outcome = search?.has('programmee')
    ? 'Soutenance programmée'
    : search?.has('deplacee')
      ? 'Soutenance déplacée'
      : null;
  // Arrivée après une programmation ou un déplacement : le focus va à la confirmation (N-2).
  const outcomeRef = useRef<HTMLDivElement>(null);
  useFocusWhen(defense && !done ? outcome : null, outcomeRef);

  return (
    <>
      <PageHeader
        title={name ? `Soutenance de ${name}` : `Soutenance ${ref}`}
        description={
          defense?.subject
            ? [defense.subject.ref, defense.subject.title].filter(Boolean).join(' · ')
            : undefined
        }
      />
      {state.status === 'loading' && <p>Chargement de la soutenance…</p>}
      {state.status === 'error' && (
        <LoadErrorAlert error={state.error} title="Soutenance indisponible" />
      )}
      {defense && state.status === 'ready' && (
        <>
          {outcome && !done && (
            <Alert tone="success" title={outcome} ref={outcomeRef}>
              {/* Libellés « Salle de TP C101 », « Amphithéâtre A » : sans « salle » devant. */}
              {studentOf(defense)} soutient le {defenseWhen(defense)} (
              {defense.room.label ?? defense.room.id}). Un avis a été envoyé à l&apos;étudiant et
              aux trois membres du jury.
            </Alert>
          )}
          {done && (
            <Alert tone="success" ref={doneRef}>
              {done}
            </Alert>
          )}
          <DefenseSummary defense={defense} />
          <JuryTable jury={defense.jury} />
          <ProjectDocuments project={state.data.project} />
          <DefenseActions
            defense={defense}
            started={state.data.started}
            onStart={() => setDone(null)}
            onDone={(message) => {
              setDone(message);
              reload();
            }}
          />
        </>
      )}
      <p>
        <a href={PATHS.adminDefenses()}>Revenir au planning des soutenances</a>
      </p>
    </>
  );
}

interface SummaryRow {
  label: string;
  value: string;
}

function DefenseSummary({ defense }: { defense: Defense }) {
  const decision = decisionLabel(defense);
  const rows: SummaryRow[] = [
    { label: 'Date', value: defenseWhen(defense) },
    { label: 'Salle', value: defense.room.label ?? defense.room.id },
    { label: 'Étudiant', value: nameLabel(defense.student) },
    { label: "Identifiant de l'étudiant", value: defense.student?.id ?? EMPTY },
    {
      label: 'Sujet',
      value: defense.subject ? `${defense.subject.ref} · ${defense.subject.title ?? EMPTY}` : EMPTY,
    },
    { label: 'État', value: DEFENSE_STATUS_LABELS[defense.status] },
    ...(decision ? [{ label: 'Décision', value: decision }] : []),
    ...(defense.remarks ? [{ label: 'Observations', value: defense.remarks }] : []),
  ];
  return (
    <DataTable<SummaryRow>
      caption="Soutenance"
      rowHeaders
      columns={[
        { key: 'label', header: 'Rubrique' },
        { key: 'value', header: 'Détail' },
      ]}
      rows={rows}
      getRowKey={(row) => row.label}
    />
  );
}

function ProjectDocuments({ project }: { project: Settled<Project> }) {
  if (!project.ok) return <LoadErrorAlert error={project.error} title="Pièces indisponibles" />;
  return <DocumentsTable documents={project.value.documents ?? []} uploaderLabel={authorLabel} />;
}

function DefenseActions({
  defense,
  started,
  onStart,
  onDone,
}: {
  defense: Defense;
  started: boolean;
  onStart: () => void;
  onDone: (message: string) => void;
}) {
  if (defense.status === 'archived') {
    return (
      <Alert tone="info" title="Dossier archivé">
        Les pièces restent consultables par l&apos;étudiant, son encadrant, le jury et la scolarité.
        Elles ne peuvent plus être remplacées.
      </Alert>
    );
  }
  if (defense.status === 'report-filed') {
    return (
      <section>
        <h2>Archivage</h2>
        <p>
          Le rapport de soutenance est déposé. Après archivage, aucune pièce ni aucun rapport ne
          pourra plus être déposé.
        </p>
        <ArchivePanel defense={defense} onStart={onStart} onArchived={onDone} />
      </section>
    );
  }
  if (started) {
    return (
      <section>
        <h2>Rapport de soutenance</h2>
        <p>
          La soutenance a eu lieu&nbsp;: déposez le rapport à la place du président du jury si
          besoin. L&apos;étudiant et son encadrant sont prévenus par un avis.
        </p>
        <DefenseReportForm
          defense={defense}
          onStart={onStart}
          onFiled={() =>
            onDone(
              'Le rapport de soutenance est enregistré. Vous pouvez maintenant archiver le dossier.',
            )
          }
        />
      </section>
    );
  }
  return (
    <section>
      <h2>Soutenance à venir</h2>
      <p>Un déplacement ou une annulation est signalé à l&apos;étudiant et au jury par un avis.</p>
      <p>
        <a href={PATHS.adminSchedule(defense.projectId)}>Déplacer ou changer le jury</a>
      </p>
      <CancellationPanel defense={defense} onStart={onStart} />
    </section>
  );
}

function ArchivePanel({
  defense,
  onStart,
  onArchived,
}: {
  defense: Defense;
  onStart: () => void;
  onArchived: (message: string) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FormErrors | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  useErrorFocus(errors, null, errorRef);

  const archive = async () => {
    onStart();
    setErrors(null);
    setPending(true);
    try {
      await archiveDefense(defense.ref);
      setConfirming(false);
      onArchived("Le dossier est archivé. L'étudiant et son encadrant sont prévenus par un avis.");
    } catch (error) {
      setErrors(formErrors(error));
    } finally {
      setPending(false);
    }
  };

  const cancel = () => {
    setConfirming(false);
    setErrors(null);
  };

  return (
    <>
      {errors && (
        <FormErrorAlert ref={errorRef} errors={errors} title="L'archivage n'a pas abouti" />
      )}
      {confirming ? (
        <Alert tone="warning" title={`Archiver le dossier de ${studentOf(defense)}\u202f?`}>
          <p>L&apos;archivage est définitif&nbsp;: les pièces ne pourront plus être remplacées.</p>
          <Button variant="danger" loading={pending} onClick={() => void archive()}>
            Confirmer l&apos;archivage
          </Button>{' '}
          <Button variant="ghost" disabled={pending} onClick={cancel}>
            Annuler
          </Button>
        </Alert>
      ) : (
        <Button onClick={() => setConfirming(true)}>Archiver le dossier</Button>
      )}
    </>
  );
}

function CancellationPanel({ defense, onStart }: { defense: Defense; onStart: () => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FormErrors>(NO_FORM_ERRORS);
  const form = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  // Envoi refusé : focus sur le motif en erreur, sinon sur le message de l'API (N-2).
  useErrorFocus(errors, form, errorRef);
  // Formulaire ouvert à la place du bouton : focus sur son titre ; fermé (« Fermer ») : le bouton
  // revient et reprend le focus (N3-2).
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  useFocusWhen(open, heading);
  const backToOpener = useReturnFocus(!open, opener);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onStart();
    setErrors(NO_FORM_ERRORS);
    setPending(true);
    try {
      await cancelDefense(defense.ref, { reason: reason.trim() });
      // La page change : le bouton reste « Chargement… » jusqu'au planning.
      navigateTo(PATHS.adminDefenses({ cancelled: defense.ref }));
    } catch (error) {
      setErrors(formErrors(error, ['reason']));
      setPending(false);
    }
  };

  const close = () => {
    backToOpener();
    setOpen(false);
    setReason('');
    setErrors(NO_FORM_ERRORS);
  };

  if (!open) {
    return (
      <Button ref={opener} variant="danger" onClick={() => setOpen(true)}>
        Annuler la soutenance
      </Button>
    );
  }
  return (
    <form
      ref={form}
      aria-label={`Annuler la soutenance de ${studentOf(defense)}`}
      noValidate
      onSubmit={submit}
    >
      <h3 ref={heading} tabIndex={-1}>
        Annuler la soutenance de {studentOf(defense)}
      </h3>
      <p>
        Le créneau, la salle et les membres du jury sont libérés. Le dossier reste complet et pourra
        être programmé de nouveau.
      </p>
      <FormErrorAlert ref={errorRef} errors={errors} title="La soutenance n'a pas été annulée" />
      <TextField
        multiline
        rows={3}
        label="Motif de l'annulation"
        name="reason"
        required
        hint={`Communiqué à l'étudiant et au jury. De 5 à ${formatNumber(REASON_MAX_LENGTH)} caractères.`}
        maxLength={REASON_MAX_LENGTH}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        error={errors.fields.reason}
      />
      <Button type="submit" variant="danger" loading={pending}>
        Confirmer l&apos;annulation
      </Button>{' '}
      <Button variant="ghost" disabled={pending} onClick={close}>
        Fermer
      </Button>
    </form>
  );
}
