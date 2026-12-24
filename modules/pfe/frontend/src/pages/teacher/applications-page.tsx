'use client';

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import {
  Alert,
  Button,
  DataTable,
  FilterGroup,
  PANEL,
  PageHeader,
  Ref,
  TextField,
  keepRefs,
} from '../../ui';
import {
  acceptApplication,
  listMySubjects,
  listReceivedApplications,
  rejectApplication,
  type Application,
  type ApplicationStatus,
  type SubjectSummary,
} from '../../api';
import { FormErrorAlert } from '../../components/error-alert';
import { NO_FORM_ERRORS, formErrors, type FormErrors } from '../../errors';
import {
  APPLICATION_STATUS_LABELS,
  EMPTY,
  formatDate,
  formatNumber,
  nameLabel,
  personName,
  plural,
} from '../../format';
import { replaceLocationSearch, useLocationSearch } from '../../navigation';
import { PATHS } from '../../paths';
import { optional } from '../../settle';
import { useErrorFocus, useFocusOnOpen } from '../../submit-focus';
import { useApiData } from '../../use-api-data';
import { isPublished } from '../../subject-labels';

const REASON_MAX_LENGTH = 500;

/** Filtres de statut, dans l'ordre de l'ancienne page ; « Toutes » exclut les retirées (API). */
const STATUS_FILTERS: { status: ApplicationStatus | ''; label: string }[] = [
  { status: '', label: 'Toutes' },
  { status: 'pending', label: 'En attente' },
  { status: 'accepted', label: 'Acceptées' },
  { status: 'rejected', label: 'Refusées' },
  { status: 'withdrawn', label: 'Retirées' },
];

const isStatus = (value: string | null | undefined): value is ApplicationStatus =>
  STATUS_FILTERS.some((filter) => filter.status !== '' && filter.status === value);

/** Champ du filtre, nommé comme le paramètre de `listReceivedApplications` (`query.subjectRef`). */
const FILTER_FIELDS = ['subjectRef'] as const;

interface Filters {
  subjectRef: string;
  status: ApplicationStatus | '';
}

/**
 * Candidatures reçues sur les sujets de l'enseignant (`enseignant/candidatures`), acceptation et
 * refus. L'adresse peut porter le sujet (`?sujet=<cote>`, lien des avis et de « Mes sujets ») et le
 * statut (`?statut=pending`, lien de l'accueil) ; elle n'est connue qu'au navigateur.
 */
export function TeacherApplicationsPage() {
  const search = useLocationSearch();
  return (
    <>
      <PageHeader
        title="Candidatures reçues"
        description="Accepter une candidature affecte l'étudiant au sujet&#x202f;; ses autres candidatures sont alors retirées. Une affectation ne peut être annulée que par la scolarité."
      />
      {search === null ? (
        <p>Chargement des candidatures…</p>
      ) : (
        <ReceivedApplications
          initial={{
            subjectRef: search.get('sujet')?.trim() ?? '',
            status: isStatus(search.get('statut'))
              ? (search.get('statut') as ApplicationStatus)
              : '',
          }}
        />
      )}
    </>
  );
}

type Decision = { kind: 'accept' | 'reject'; application: Application };

/** Nom affiché d'un candidat : son nom, sinon son identifiant (libellés des boutons et messages). */
const candidateName = (application: Application) =>
  personName(application.student) ?? application.student.id;

function ReceivedApplications({ initial }: { initial: Filters }) {
  const [subjectDraft, setSubjectDraft] = useState(initial.subjectRef);
  const [filters, setFilters] = useState<Filters>(initial);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const subjectListId = useId();

  const loadApplications = useCallback(
    () =>
      listReceivedApplications({
        ...(filters.subjectRef ? { subjectRef: filters.subjectRef } : {}),
        ...(filters.status ? { status: filters.status } : {}),
      }),
    [filters],
  );
  const { state, reload } = useApiData(loadApplications);
  const loadSubjects = useCallback(() => optional(listMySubjects()), []);
  const { state: subjects, reload: reloadSubjects } = useApiData(loadSubjects);

  // Sujets publiés de l'enseignant : choix du filtre, places restantes ; facultatifs.
  const published =
    subjects.status === 'ready' ? (subjects.data?.data ?? []).filter(isPublished) : [];
  const knownSubjects = subjects.status === 'ready' && subjects.data !== null;
  const selected = published.find((subject) => subject.ref === filters.subjectRef);

  // Une VALIDATION_FAILED sur le filtre (`query.subjectRef`) s'affiche sous son champ (R42).
  const loadErrors =
    state.status === 'error' ? formErrors(state.error, FILTER_FIELDS) : NO_FORM_ERRORS;

  const applyFilters = (next: Filters) => {
    setFilters(next);
    setDone(null);
    setDecision(null);
    // Mêmes paramètres que les liens des avis, de « Mes sujets » et de l'accueil.
    replaceLocationSearch({ sujet: next.subjectRef, statut: next.status });
  };

  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    applyFilters({ ...filters, subjectRef: subjectDraft.trim() });
  };

  // Bouton « Accepter » ou « Refuser » qui a ouvert le panneau : il reprend le focus à sa fermeture.
  const trigger = useRef<HTMLElement | null>(null);
  const doneRef = useRef<HTMLDivElement>(null);

  // La décision prise, sa ligne n'a plus de bouton : le focus va au message de confirmation.
  useEffect(() => {
    if (done) doneRef.current?.focus();
  }, [done]);

  const decide = (next: Decision, button: HTMLElement) => {
    trigger.current = button;
    setDecision(next);
    setDone(null);
  };

  const closePanel = () => {
    setDecision(null);
    trigger.current?.focus();
  };

  const onDecided = (message: string) => {
    setDecision(null);
    setDone(message);
    reload();
    reloadSubjects();
  };

  return (
    <>
      <form role="search" aria-label="Filtrer les candidatures" noValidate onSubmit={search}>
        <TextField
          label="Sujet"
          name="subjectRef"
          hint="Cote du sujet, par exemple PFE-2027-014&#x202f;; laissez vide pour tous vos sujets."
          maxLength={30}
          list={subjectListId}
          value={subjectDraft}
          onChange={(event) => setSubjectDraft(event.target.value)}
          error={loadErrors.fields.subjectRef}
        />
        <datalist id={subjectListId}>
          {published.map((subject) => (
            <option key={subject.ref} value={subject.ref} label={subject.title ?? subject.ref} />
          ))}
        </datalist>
        <Button type="submit" variant="secondary">
          Filtrer
        </Button>{' '}
        {filters.subjectRef && (
          <Button
            variant="ghost"
            onClick={() => {
              setSubjectDraft('');
              applyFilters({ ...filters, subjectRef: '' });
            }}
          >
            Tous les sujets
          </Button>
        )}
      </form>
      <FilterGroup
        label="Statut des candidatures"
        options={STATUS_FILTERS.map(({ status, label }) => ({ value: status, label }))}
        value={filters.status}
        onChange={(status) => applyFilters({ ...filters, status })}
      />

      {selected && <SubjectPlaces subject={selected} />}
      {knownSubjects && published.length === 0 && (
        <Alert tone="info" title="Aucun de vos sujets n'est encore publié">
          <p>
            Les candidatures arrivent ici dès que la scolarité a validé un sujet et que les
            étudiants peuvent candidater.
          </p>
          <a href={PATHS.teacherSubjects}>Voir mes sujets</a>
        </Alert>
      )}
      {done && (
        <div ref={doneRef} tabIndex={-1}>
          <Alert tone="success">{done}</Alert>
        </div>
      )}
      {/* Une clé par candidature : passer à un autre étudiant repart d'un panneau vierge (message
          saisi, erreur), jamais de celui du précédent. */}
      {decision?.kind === 'accept' && (
        <AcceptancePanel
          key={decision.application.id}
          application={decision.application}
          onCancel={closePanel}
          onAccepted={onDecided}
        />
      )}
      {decision?.kind === 'reject' && (
        <RejectionPanel
          key={decision.application.id}
          application={decision.application}
          onCancel={closePanel}
          onRejected={onDecided}
        />
      )}

      {state.status === 'loading' && <p>Chargement des candidatures…</p>}
      <FormErrorAlert errors={loadErrors} title="Candidatures indisponibles" />
      {state.status === 'ready' && (
        <p aria-live="polite">{plural(state.data.data.length, 'candidature', 'candidatures')}</p>
      )}
      {state.status === 'ready' && (
        <ApplicationsTable
          applications={state.data.data}
          filtered={Boolean(filters.subjectRef || filters.status)}
          onDecide={decide}
        />
      )}
    </>
  );
}

function SubjectPlaces({ subject }: { subject: SubjectSummary }) {
  return (
    <p>
      <Ref>{subject.ref}</Ref> · {subject.title ?? 'Sans titre'}&nbsp;:{' '}
      {plural(subject.placesLeft ?? 0, 'place restante', 'places restantes')} sur{' '}
      {formatNumber(subject.capacity ?? 0)}
      {subject.status === 'closed' && ' · sujet clôturé'}
    </p>
  );
}

/** Le sujet accepte encore une affectation (validé, avec une place libre). */
const canAccept = (application: Application) =>
  application.status === 'pending' &&
  application.subject.status === 'validated' &&
  (application.subject.placesLeft ?? 1) > 0;

function ApplicationsTable({
  applications,
  filtered,
  onDecide,
}: {
  applications: Application[];
  filtered: boolean;
  /** `button` : le bouton de la ligne, qui reprendra le focus à la fermeture du panneau. */
  onDecide: (decision: Decision, button: HTMLElement) => void;
}) {
  return (
    <DataTable<Application>
      caption="Candidatures reçues"
      hideCaption
      columns={[
        { key: 'student', header: 'Étudiant', render: (row) => nameLabel(row.student) },
        {
          key: 'subject',
          header: 'Sujet',
          nowrap: true,
          render: (row) => (
            <a href={PATHS.teacherSubject(row.subject.ref)}>
              <Ref>{row.subject.ref}</Ref>
            </a>
          ),
        },
        {
          key: 'createdAt',
          header: 'Envoyée le',
          nowrap: true,
          render: (row) => formatDate(row.createdAt),
        },
        { key: 'message', header: 'Message', render: (row) => row.message ?? EMPTY },
        {
          key: 'status',
          header: 'Statut',
          render: (row) => (
            <>
              {APPLICATION_STATUS_LABELS[row.status]}
              {row.rejectionReason && row.status !== 'pending' && (
                <>
                  <br />
                  Motif&nbsp;: {keepRefs(row.rejectionReason)}
                </>
              )}
            </>
          ),
        },
        {
          key: 'action',
          header: 'Action',
          render: (row) =>
            row.status === 'pending' && (
              <>
                {canAccept(row) && (
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={`Accepter la candidature de ${candidateName(row)} au sujet ${row.subject.ref}`}
                    onClick={(event) =>
                      onDecide({ kind: 'accept', application: row }, event.currentTarget)
                    }
                  >
                    Accepter
                  </Button>
                )}{' '}
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Refuser la candidature de ${candidateName(row)} au sujet ${row.subject.ref}`}
                  onClick={(event) =>
                    onDecide({ kind: 'reject', application: row }, event.currentTarget)
                  }
                >
                  Refuser
                </Button>
              </>
            ),
        },
      ]}
      rows={applications}
      getRowKey={(row) => String(row.id)}
      emptyMessage={
        filtered
          ? 'Aucune candidature ne correspond à ces critères.'
          : 'Aucune candidature reçue pour l’instant. Vous serez prévenu de chaque nouvelle candidature par un avis.'
      }
    />
  );
}

function AcceptancePanel({
  application,
  onCancel,
  onAccepted,
}: {
  application: Application;
  onCancel: () => void;
  onAccepted: (message: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FormErrors | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const name = candidateName(application);
  // Affectation refusée : focus sur le message de l'API, dans le panneau (N-2).
  useErrorFocus(errors, null, errorRef);
  const ref = application.subject.ref;
  const lastPlace = application.subject.placesLeft === 1;
  const question = `Affecter ${name} au sujet ${ref}\u202f?`;

  useFocusOnOpen(panel);

  const accept = async () => {
    setErrors(null);
    setPending(true);
    try {
      await acceptApplication(application.id);
      onAccepted(
        `${name} est affecté au sujet ${ref}.${lastPlace ? ' Le sujet est complet\u00a0: il est clôturé.' : ''} L'étudiant est prévenu par un avis.`,
      );
    } catch (error) {
      setErrors(formErrors(error));
      setPending(false);
    }
  };

  // Le panneau (et le refus éventuel de l'API : plus en dernière année, référentiel injoignable)
  // forme un groupe nommé par la question, qui reçoit le focus à l'ouverture.
  return (
    <div ref={panel} role="group" aria-label={question} tabIndex={-1}>
      {errors && (
        <FormErrorAlert ref={errorRef} errors={errors} title={`${name} ne peut pas être affecté`} />
      )}
      <Alert tone="warning" title={question}>
        <p>
          L&apos;étudiant sera affecté au sujet et prévenu par un avis. Ses autres candidatures
          seront retirées.
          {lastPlace &&
            " C'est la dernière place\u00a0: le sujet sera clôturé et ses autres candidatures en attente refusées automatiquement, les étudiants prévenus."}
        </p>
        <p>Une affectation ne peut être annulée que par la scolarité.</p>
        <Button loading={pending} onClick={() => void accept()}>
          Affecter {name}
        </Button>{' '}
        <Button variant="ghost" disabled={pending} onClick={onCancel}>
          Annuler
        </Button>
      </Alert>
    </div>
  );
}

function RejectionPanel({
  application,
  onCancel,
  onRejected,
}: {
  application: Application;
  onCancel: () => void;
  onRejected: (message: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FormErrors>(NO_FORM_ERRORS);
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const name = candidateName(application);
  // Le même étudiant peut candidater à plusieurs sujets : le panneau dit lequel (N3-3).
  const ref = application.subject.ref;

  useFocusOnOpen(heading);
  // Refus non enregistré : focus sur le message en erreur, sinon sur celui de l'API (N-2).
  useErrorFocus(errors, form, errorRef);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrors(NO_FORM_ERRORS);
    setPending(true);
    try {
      const text = reason.trim();
      await rejectApplication(application.id, text ? { reason: text } : {});
      onRejected(
        `La candidature de ${name} au sujet ${ref} est refusée. L'étudiant est prévenu par un avis.`,
      );
    } catch (error) {
      setErrors(formErrors(error, ['reason']));
      setPending(false);
    }
  };

  return (
    <form
      ref={form}
      aria-label={`Refuser la candidature de ${name} au sujet ${ref}`}
      style={PANEL}
      noValidate
      onSubmit={submit}
    >
      <h2 ref={heading} tabIndex={-1}>
        Refuser la candidature de {keepRefs(name)} au sujet <Ref>{ref}</Ref>
      </h2>
      <FormErrorAlert ref={errorRef} errors={errors} title="Le refus n'a pas été enregistré" />
      <TextField
        multiline
        rows={3}
        label="Message à l'étudiant"
        name="reason"
        hint={`Facultatif. Il le recevra avec la décision. ${formatNumber(REASON_MAX_LENGTH)} caractères au maximum.`}
        maxLength={REASON_MAX_LENGTH}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        error={errors.fields.reason}
      />
      <Button type="submit" variant="danger" loading={pending}>
        Refuser la candidature
      </Button>{' '}
      <Button variant="ghost" disabled={pending} onClick={onCancel}>
        Annuler
      </Button>
    </form>
  );
}
