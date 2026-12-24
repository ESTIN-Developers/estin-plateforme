'use client';

import {
  useCallback,
  useId,
  useRef,
  useState,
  type FormEvent,
  type Ref as ElementRef,
} from 'react';
import {
  Alert,
  ApiClientError,
  Button,
  DataTable,
  PageHeader,
  Ref,
  TextField,
  keepRefs,
  type ModulePageProps,
} from '../../ui';
import {
  getDefenseAvailability,
  getProject,
  listDefenseSlots,
  rescheduleDefense,
  scheduleDefense,
  sendProjectReminder,
  verifyDefenseSchedule,
  type Check,
  type Defense,
  type DefenseScheduleInput,
  type DefenseVerification,
  type Project,
  type RoomAvailability,
  type TimeSlot,
} from '../../api';
import { ChecksTable } from '../../components/checks-table';
import { hoursLabel, juryLabel } from '../../components/defense-details';
import { DocumentsTable } from '../../components/documents-table';
import { FormErrorAlert, LoadErrorAlert } from '../../components/error-alert';
import { NO_FORM_ERRORS, formErrors, type FormErrors } from '../../errors';
import {
  EMPTY,
  authorLabel,
  formatDate,
  formatNumber,
  formatTime,
  isoDay,
  nameLabel,
  personName,
  plural,
} from '../../format';
import { navigateTo } from '../../navigation';
import { PATHS } from '../../paths';
import { optional } from '../../settle';
import { useApiData } from '../../use-api-data';
import { SCHEDULE_CHECK_LABELS } from './labels';
import { useErrorFocus, useFocusWhen } from '../../submit-focus';
import { missingLabel, reminderMessage } from './reminder';

const REMARKS_MAX_LENGTH = 500;

/** Identifiant de dossier : entier positif (`ProjectId` du contrat). */
const PROJECT_ID = /^[1-9]\d{0,9}$/;

/**
 * Chemins de l'API → champs du formulaire : corps de la programmation, `query.date` des
 * disponibilités, `query.excludeRef` de la vérification d'un déplacement (sous « Soutenance
 * déplacée »). Les autres chemins (`projectId`…) vont dans l'Alert.
 */
const SCHEDULE_FIELDS: Readonly<Record<string, string>> = {
  date: 'date',
  start: 'start',
  roomId: 'roomId',
  presidentId: 'presidentId',
  examinerId: 'examinerId',
  remarks: 'remarks',
  'query.date': 'date',
  'query.excludeRef': 'excludeRef',
};

/**
 * Programmation de la soutenance d'un dossier (`administration/soutenances/programmer/:id`, id du
 * dossier), ou son déplacement si le dossier a déjà une soutenance programmée. Le dossier est
 * indispensable ; les jours ouverts (aide du champ « Jour ») sont facultatifs.
 */
export function AdminSchedulePage({ params }: ModulePageProps) {
  const rawId = params.id ?? '';
  const projectId = PROJECT_ID.test(rawId) ? Number(rawId) : null;
  const load = useCallback(
    () =>
      projectId === null
        ? Promise.reject(new Error('Identifiant de dossier invalide.'))
        : Promise.all([getProject(projectId), optional(listDefenseSlots())]),
    [projectId],
  );
  const { state } = useApiData(load);

  const project = state.status === 'ready' ? state.data[0] : null;
  // Étudiant sans nom (référentiel) : titre générique, son identifiant figure dans le dossier.
  const name = project ? personName(project.student) : null;
  const verb = project?.defense?.status === 'scheduled' ? 'Déplacer' : 'Programmer';

  return (
    <>
      <PageHeader
        title={name ? `${verb} la soutenance de ${name}` : `${verb} une soutenance`}
        description={
          project
            ? [project.subject.ref, project.subject.title].filter(Boolean).join(' · ')
            : undefined
        }
      />
      {projectId === null && (
        <Alert tone="error" title="Dossier indisponible">
          Ce dossier n&apos;existe pas. Ouvrez-le depuis le suivi des dossiers.
        </Alert>
      )}
      {projectId !== null && state.status === 'loading' && <p>Chargement du dossier…</p>}
      {projectId !== null && state.status === 'error' && (
        <LoadErrorAlert error={state.error} title="Dossier indisponible" />
      )}
      {project && state.status === 'ready' && (
        <ProjectSchedule
          project={project}
          openDays={(state.data[1]?.data ?? [])
            .filter((day) => day.slots.length > 0)
            .map((day) => day.date)}
        />
      )}
      <p>
        <a href={PATHS.adminProjects({ filter: 'complete' })}>Revenir aux dossiers à programmer</a>
      </p>
    </>
  );
}

function ProjectSchedule({ project, openDays }: { project: Project; openDays: string[] }) {
  const defense = project.defense ?? null;
  if (defense && defense.status !== 'scheduled') {
    return (
      <Alert tone="info" title={`La soutenance ${defense.ref} ne peut plus être déplacée`}>
        <p>Le rapport de soutenance est déposé.</p>
        <a href={PATHS.adminDefense(defense.ref)}>
          Voir la soutenance <Ref>{defense.ref}</Ref>
        </a>
      </Alert>
    );
  }
  if (!defense && !project.complete) return <IncompleteProject project={project} />;
  // Une clé par soutenance : un autre dossier ou une autre soutenance repart d'un formulaire neuf.
  return (
    <ScheduleForm
      key={defense?.ref ?? `dossier-${project.id}`}
      project={project}
      defense={defense}
      openDays={openDays}
    />
  );
}

/** Dossier incomplet : pièces manquantes et rappel à qui doit les déposer. */
function IncompleteProject({ project }: { project: Project }) {
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [errors, setErrors] = useState<FormErrors | null>(null);
  // Rappel envoyé ou refusé : focus sur le message (N-2).
  const sentRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  useFocusWhen(sent, sentRef);
  useErrorFocus(errors, null, errorRef);

  const remind = async () => {
    setSent(null);
    setErrors(null);
    setPending(true);
    try {
      const { recipients } = await sendProjectReminder(project.id);
      setSent(reminderMessage(recipients, project));
    } catch (error) {
      setErrors(formErrors(error));
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <Alert tone="warning" title="Dossier incomplet">
        La soutenance pourra être programmée quand le dossier sera complet. Manque&nbsp;:{' '}
        {missingLabel(project)}.
      </Alert>
      {sent && (
        <Alert tone="success" ref={sentRef}>
          {sent}
        </Alert>
      )}
      {errors && (
        <FormErrorAlert ref={errorRef} errors={errors} title="Le rappel n'a pas été envoyé" />
      )}
      <p>
        <Button variant="secondary" loading={pending} onClick={() => void remind()}>
          Envoyer un rappel
        </Button>
      </p>
      <DocumentsTable documents={project.documents ?? []} uploaderLabel={authorLabel} />
    </>
  );
}

interface Values {
  start: string;
  roomId: string;
  presidentId: string;
  examinerId: string;
  remarks: string;
}

/** Résultat de la dernière action : vérification, ou refus de l'API (avec ses vérifications). */
type Outcome =
  | { kind: 'verified'; verification: DefenseVerification }
  | { kind: 'refused'; errors: FormErrors; checks: Check[] | null };

const juryMember = (defense: Defense | null, role: 'president' | 'examiner') =>
  defense?.jury.find((member) => member.role === role)?.id ?? '';

const isCheck = (value: unknown): value is Check =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as Check).code === 'string' &&
  typeof (value as Check).ok === 'boolean' &&
  typeof (value as Check).message === 'string';

/**
 * Refus d'une programmation : un conflit (409 `PFE_SCHEDULE_CONFLICT`, ou `RESOURCE_CONFLICT` d'un
 * dossier ou d'un étudiant) porte toutes les vérifications dans `detail.checks` et les champs en
 * cause dans `detail.fields` ; une VALIDATION_FAILED place ses messages sous les champs.
 */
function refusal(error: unknown): Outcome {
  if (error instanceof ApiClientError && error.status === 409) {
    const detail = error.detail as { checks?: unknown; fields?: unknown } | null | undefined;
    if (Array.isArray(detail?.checks)) {
      const checks = detail.checks.filter(isCheck);
      const fields: Record<string, string> = {};
      for (const field of Array.isArray(detail.fields) ? detail.fields : []) {
        const { path, message } = (field ?? {}) as { path?: unknown; message?: unknown };
        const name = typeof path === 'string' ? SCHEDULE_FIELDS[path] : undefined;
        if (name && typeof message === 'string') fields[name] ??= message;
      }
      return {
        kind: 'refused',
        errors: {
          message: error.message,
          details: checks.filter((check) => !check.ok).map((check) => check.message),
          fields,
        },
        checks,
      };
    }
  }
  return { kind: 'refused', errors: formErrors(error, SCHEDULE_FIELDS), checks: null };
}

/** Champ du formulaire d'une vérification en échec (`detail.field`). */
const checkField = (check: Check) => {
  const field = (check.detail as { field?: unknown } | null | undefined)?.field;
  return typeof field === 'string' ? SCHEDULE_FIELDS[field] : undefined;
};

/** Soutenance en conflit ou déjà programmée d'une vérification en échec (`detail.defenseRef`). */
const checkDefense = (check: Check) => {
  const ref = (check.detail as { defenseRef?: unknown } | null | undefined)?.defenseRef;
  return typeof ref === 'string' ? ref : undefined;
};

function ScheduleForm({
  project,
  defense,
  openDays,
}: {
  project: Project;
  defense: Defense | null;
  openDays: string[];
}) {
  // Jour choisi ; vide : le jour proposé par l'API (prochain jour de soutenances).
  const [day, setDay] = useState(defense ? isoDay(defense.start) : '');
  const [values, setValues] = useState<Values>({
    start: defense ? formatTime(defense.start) : '',
    roomId: defense?.room.id ?? '',
    presidentId: juryMember(defense, 'president'),
    examinerId: juryMember(defense, 'examiner'),
    remarks: defense?.remarks ?? '',
  });
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [pending, setPending] = useState<'verify' | 'save' | null>(null);
  const jurorsId = useId();
  // Vérification ou enregistrement : focus sur le résultat (N-2) — premier champ en erreur, sinon
  // le message du refus ; résultat de la vérification.
  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  useErrorFocus(outcome?.kind === 'refused' ? outcome.errors : null, formRef, errorRef);
  useFocusWhen(outcome?.kind === 'verified' ? outcome : null, noticeRef);

  // Le jour accompagne ses disponibilités : pendant le chargement d'un autre jour, les créneaux,
  // salles et planning du jour précédent ne sont plus proposés.
  const loadAvailability = useCallback(
    () => getDefenseAvailability(day ? { date: day } : {}).then((data) => ({ day, data })),
    [day],
  );
  const { state: availability } = useApiData(loadAvailability);
  const available =
    availability.status === 'ready' && availability.data.day === day
      ? availability.data.data
      : null;
  const date = day || available?.planning.date || '';

  const availabilityErrors =
    availability.status === 'error'
      ? formErrors(availability.error, SCHEDULE_FIELDS)
      : NO_FORM_ERRORS;
  const checks =
    outcome?.kind === 'verified' ? outcome.verification.checks : (outcome?.checks ?? null);
  const failed = (checks ?? []).filter((check) => !check.ok);
  const fieldError = (name: string): string | undefined =>
    (outcome?.kind === 'refused' ? outcome.errors.fields[name] : undefined) ??
    failed.find((check) => checkField(check) === name)?.message ??
    availabilityErrors.fields[name];
  const conflicts = new Set(failed.map(checkDefense).filter(Boolean));

  // Tout changement rend périmé le dernier résultat (vérification ou refus) : il décrivait d'autres
  // valeurs. Comme pour le jour, il disparaît avec ses messages sous les champs et ses conflits.
  const set = (name: keyof Values) => (value: string) => {
    setValues((current) => ({ ...current, [name]: value }));
    setOutcome(null);
  };

  const input = (): DefenseScheduleInput => {
    const remarks = values.remarks.trim();
    return {
      date,
      start: values.start,
      roomId: values.roomId,
      presidentId: values.presidentId.trim(),
      examinerId: values.examinerId.trim(),
      ...(remarks ? { remarks } : {}),
    };
  };

  const verify = async () => {
    setOutcome(null);
    setPending('verify');
    try {
      const verification = await verifyDefenseSchedule(
        { projectId: project.id, ...input() },
        defense ? { excludeRef: defense.ref } : {},
      );
      setOutcome({ kind: 'verified', verification });
    } catch (error) {
      setOutcome(refusal(error));
    } finally {
      setPending(null);
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setOutcome(null);
    setPending('save');
    try {
      const saved = defense
        ? await rescheduleDefense(defense.ref, input())
        : await scheduleDefense({ projectId: project.id, ...input() });
      // La page change : le bouton reste « Chargement… » jusqu'à la soutenance.
      navigateTo(PATHS.adminDefense(saved.ref, defense ? 'deplacee' : 'programmee'));
    } catch (error) {
      setOutcome(refusal(error));
      setPending(null);
    }
  };

  const slots = withCurrent(
    (available?.slots ?? []).map((slot) => ({ value: slot.start, label: slotLabel(slot) })),
    values.start,
    `${values.start} (hors des créneaux du jour)`,
  );
  const rooms = withCurrent(
    (available?.rooms ?? []).map((room) => ({ value: room.roomId, label: roomLabel(room) })),
    values.roomId,
    `${(values.roomId === defense?.room.id ? defense.room.label : null) ?? values.roomId} (non proposée)`,
  );
  const supervisorId = project.supervisor?.id;
  const jurors = (available?.jurors ?? []).filter((juror) => juror.id !== supervisorId);

  return (
    <>
      <form
        ref={formRef}
        aria-label={defense ? `Déplacer la soutenance ${defense.ref}` : 'Programmer la soutenance'}
        noValidate
        onSubmit={submit}
      >
        {outcome?.kind === 'refused' && (
          <FormErrorAlert
            ref={errorRef}
            errors={outcome.errors}
            title="La soutenance n'est pas enregistrée"
          />
        )}
        {defense && (
          <TextField
            label="Soutenance déplacée"
            name="excludeRef"
            readOnly
            hint="Elle libère son créneau, sa salle et son jury pendant les vérifications."
            value={defense.ref}
            error={fieldError('excludeRef')}
          />
        )}
        <TextField
          label="Jour"
          name="date"
          type="date"
          required
          hint={
            openDays.length > 0
              ? `Jours de soutenances\u00a0: ${openDays.map(formatDate).join(', ')}.`
              : 'Aucune plage de soutenances ouverte\u00a0: ouvrez-en dans les paramètres.'
          }
          value={date}
          onChange={(event) => {
            setDay(event.target.value);
            setOutcome(null);
          }}
          error={fieldError('date')}
        />
        {!available && availability.status !== 'error' && <p>Chargement des disponibilités…</p>}
        <FormErrorAlert errors={availabilityErrors} title="Disponibilités indisponibles" />
        {(available || availability.status === 'error') && (
          <>
            <Choices
              legend="Créneau"
              name="start"
              options={slots}
              value={values.start}
              onChange={set('start')}
              error={fieldError('start')}
              empty={
                available
                  ? 'Aucun créneau ce jour-là\u00a0: ouvrez une plage horaire dans les paramètres.'
                  : undefined
              }
            />
            <Choices
              legend="Salle"
              name="roomId"
              options={rooms}
              value={values.roomId}
              onChange={set('roomId')}
              error={fieldError('roomId')}
              empty={available ? "Aucune salle n'est ouverte aux soutenances." : undefined}
            />
          </>
        )}
        <TextField
          label="Président du jury"
          name="presidentId"
          required
          list={jurorsId}
          maxLength={40}
          hint="Identifiant de l'enseignant (ens-NNNN)&nbsp;: choisissez dans la liste des enseignants autorisés."
          value={values.presidentId}
          onChange={(event) => set('presidentId')(event.target.value)}
          error={fieldError('presidentId')}
        />
        <TextField
          label="Examinateur"
          name="examinerId"
          required
          list={jurorsId}
          maxLength={40}
          hint="Identifiant de l'enseignant (ens-NNNN), autre que le président."
          value={values.examinerId}
          onChange={(event) => set('examinerId')(event.target.value)}
          error={fieldError('examinerId')}
        />
        <datalist id={jurorsId}>
          {jurors.map((juror) => (
            <option key={juror.id} value={juror.id} label={personName(juror) ?? juror.id} />
          ))}
        </datalist>
        <p>
          Étudiant&nbsp;: {nameLabel(project.student)} (<Ref>{project.student.id}</Ref>).
        </p>
        <p>
          Encadrant, troisième membre du jury&nbsp;: {nameLabel(project.supervisor)}
          {supervisorId && (
            <>
              {' '}
              (<Ref>{supervisorId}</Ref>)
            </>
          )}
          .
        </p>
        <TextField
          multiline
          rows={3}
          label="Observations"
          name="remarks"
          maxLength={REMARKS_MAX_LENGTH}
          hint={`Facultatif. Visibles par le jury et l'étudiant. ${formatNumber(REMARKS_MAX_LENGTH)} caractères au maximum.`}
          value={values.remarks}
          onChange={(event) => set('remarks')(event.target.value)}
          error={fieldError('remarks')}
        />
        <Button
          variant="secondary"
          loading={pending === 'verify'}
          disabled={pending !== null}
          onClick={() => void verify()}
        >
          Vérifier les disponibilités
        </Button>{' '}
        <Button type="submit" loading={pending === 'save'} disabled={pending !== null}>
          {defense ? 'Enregistrer le déplacement' : 'Confirmer la soutenance'}
        </Button>
      </form>

      <section>
        <h2>Vérifications</h2>
        {outcome?.kind === 'verified' && (
          <VerificationNotice ref={noticeRef} verification={outcome.verification} />
        )}
        {checks ? (
          <ChecksTable
            caption="Vérifications de la programmation"
            hideCaption
            checks={checks}
            labels={SCHEDULE_CHECK_LABELS}
          />
        ) : (
          <p>
            Choisissez le jour, le créneau, la salle et le jury, puis vérifiez les
            disponibilités&nbsp;: rien n&apos;est enregistré avant la confirmation. L&apos;étudiant
            et les trois membres du jury seront prévenus par un avis.
          </p>
        )}
      </section>

      {available && (
        <section>
          <h2>
            {available.planning.date
              ? `Planning du ${formatDate(available.planning.date)}`
              : 'Planning du jour'}
          </h2>
          <DataTable<Defense>
            caption={
              available.planning.date
                ? `Planning du ${formatDate(available.planning.date)}`
                : 'Planning du jour'
            }
            hideCaption
            columns={[
              { key: 'hours', header: 'Horaire', nowrap: true, render: hoursLabel },
              { key: 'room', header: 'Salle', render: (row) => row.room.label ?? row.room.id },
              { key: 'student', header: 'Étudiant', render: (row) => nameLabel(row.student) },
              { key: 'jury', header: 'Jury', render: juryLabel },
              {
                key: 'conflict',
                header: 'Conflit',
                render: (row) =>
                  row.ref === defense?.ref
                    ? 'Soutenance déplacée'
                    : conflicts.has(row.ref)
                      ? 'En conflit'
                      : EMPTY,
              },
            ]}
            rows={available.planning.defenses}
            getRowKey={(row) => row.ref}
            emptyMessage="Aucune soutenance programmée ce jour-là."
          />
        </section>
      )}
    </>
  );
}

function VerificationNotice({
  verification,
  ref,
}: {
  verification: DefenseVerification;
  ref?: ElementRef<HTMLDivElement>;
}) {
  if (verification.ok) {
    return (
      <Alert tone="success" title="Aucun conflit" ref={ref}>
        La soutenance peut être confirmée
        {verification.start && verification.end
          ? ` : de ${formatTime(verification.start)} à ${formatTime(verification.end)}.`
          : '.'}
      </Alert>
    );
  }
  const failed = verification.checks.filter((check) => !check.ok);
  return (
    <Alert
      tone="warning"
      ref={ref}
      title={`${plural(failed.length, 'point', 'points')} à régler avant de confirmer la soutenance`}
    >
      <ul>
        {failed.map((check, index) => (
          <li key={`${check.code}-${index}`}>{keepRefs(check.message)}</li>
        ))}
      </ul>
    </Alert>
  );
}

interface Choice {
  value: string;
  label: string;
}

const slotLabel = (slot: TimeSlot) =>
  `${slot.start} – ${slot.end}${slot.free ? '' : ' (aucune salle libre)'}`;

const roomLabel = (room: RoomAvailability) =>
  [
    room.label ?? room.roomId,
    room.capacity ? plural(room.capacity, 'place', 'places') : null,
    room.equipment,
  ]
    .filter(Boolean)
    .join(' · ');

/**
 * Garde visible la valeur choisie (celle de la soutenance déplacée, ou un choix fait pour un autre
 * jour) quand les disponibilités du jour ne la proposent pas : les vérifications diront pourquoi.
 */
function withCurrent(options: Choice[], value: string, label: string): Choice[] {
  return value && !options.some((option) => option.value === value)
    ? [{ value, label }, ...options]
    : options;
}

/**
 * Choix exclusif (boutons radio du design system dans un `fieldset`) ; le message d'erreur du
 * groupe s'affiche sous la dernière option, ou seul s'il n'y a aucune option.
 */
function Choices({
  legend,
  name,
  options,
  value,
  onChange,
  error,
  empty,
}: {
  legend: string;
  name: string;
  options: Choice[];
  value: string;
  onChange: (value: string) => void;
  error?: string;
  /** Texte d'une liste vide ; absent quand les disponibilités n'ont pas pu être lues. */
  empty?: string;
}) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      {options.length === 0 && empty && <p>{empty}</p>}
      {options.map((option, index) => (
        <TextField
          key={option.value}
          label={option.label}
          name={name}
          type="radio"
          value={option.value}
          checked={value === option.value}
          onChange={() => onChange(option.value)}
          error={index === options.length - 1 ? error : undefined}
        />
      ))}
      {options.length === 0 && error && <Alert tone="error">{error}</Alert>}
    </fieldset>
  );
}
