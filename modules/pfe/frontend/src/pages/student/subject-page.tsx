'use client';

import { useCallback, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  Alert,
  ApiClientError,
  Button,
  DataTable,
  PageHeader,
  TextField,
  keepRefs,
  type ModulePageProps,
} from '../../ui';
import {
  createApplication,
  getCurrentCampaign,
  getSubject,
  getSubjectEligibility,
  listMyApplications,
  type Application,
  type Campaign,
  type DataList,
  type Eligibility,
  type Subject,
} from '../../api';
import { FormErrorAlert, LoadErrorAlert } from '../../components/error-alert';
import { MaximumApplications } from '../../components/scope-notice';
import { NO_FORM_ERRORS, errorMessage, formErrors, type FormErrors } from '../../errors';
import {
  APPLICATION_STATUS_LABELS,
  EMPTY,
  formatDate,
  placesLabel,
  plural,
  teacherLabel,
} from '../../format';
import { PATHS } from '../../paths';
import { optional, settle, type Settled } from '../../settle';
import { useErrorFocus, useFocusWhen } from '../../submit-focus';
import { useApiData } from '../../use-api-data';

const MESSAGE_MAX_LENGTH = 800;

const isNotFound = (error: unknown) => error instanceof ApiClientError && error.status === 404;

/**
 * Fiche d'un sujet du catalogue et candidature (`etudiant/sujets/:ref`). Seul le sujet est
 * indispensable : sans l'éligibilité ou les candidatures, la fiche reste affichée et le panneau de
 * candidature dit ce qui manque.
 */
export function StudentSubjectPage({ params }: ModulePageProps) {
  const ref = params.ref ?? '';
  const load = useCallback(
    () =>
      Promise.all([
        getSubject(ref),
        settle(getSubjectEligibility(ref)),
        settle(listMyApplications()),
        // Rappel du maximum de candidatures dans le formulaire : facultatif.
        optional(getCurrentCampaign()),
      ]),
    [ref],
  );
  const { state, reload } = useApiData(load);
  const [sent, setSent] = useState(false);

  const subject = state.status === 'ready' ? state.data[0] : null;

  return (
    <>
      <PageHeader title={subject?.title ?? `Sujet ${ref}`} description={`Cote ${ref}`} />
      {state.status === 'loading' && <p>Chargement du sujet…</p>}
      {state.status === 'error' && (
        <LoadErrorAlert error={state.error} title="Sujet indisponible" />
      )}
      {state.status === 'ready' && (
        <>
          <SubjectSheet subject={state.data[0]} />
          <section>
            <h2>Candidater</h2>
            <ApplicationPanel
              subject={state.data[0]}
              eligibility={state.data[1]}
              applications={state.data[2]}
              campaign={state.data[3]}
              sent={sent}
              onSent={() => {
                setSent(true);
                reload();
              }}
            />
          </section>
        </>
      )}
      <p>
        <a href={PATHS.studentSubjects}>Revenir aux sujets</a>
      </p>
    </>
  );
}

interface SheetRow {
  label: string;
  value: ReactNode;
}

function SubjectSheet({ subject }: { subject: Subject }) {
  const list = (items: string[] | null | undefined) =>
    items && items.length > 0 ? (
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    ) : (
      EMPTY
    );
  const rows: SheetRow[] = [
    { label: 'Encadrant', value: teacherLabel(subject.supervisor) },
    { label: 'Domaine', value: subject.domain ?? EMPTY },
    { label: 'Description', value: subject.description ?? EMPTY },
    { label: 'Problématique', value: subject.problemStatement ?? EMPTY },
    { label: 'Résultats attendus', value: list(subject.expectedResults) },
    { label: 'Technologies', value: subject.technologies?.join(', ') || EMPTY },
    { label: 'Compétences souhaitées', value: subject.skills ?? EMPTY },
    { label: 'Conditions particulières', value: subject.conditions ?? 'Aucune' },
    {
      label: 'Places',
      value:
        subject.applicationCount === undefined
          ? placesLabel(subject)
          : `${placesLabel(subject)} · ${plural(subject.applicationCount, 'candidature reçue', 'candidatures reçues')}`,
    },
  ];
  return (
    <DataTable<SheetRow>
      caption="Fiche du sujet"
      hideCaption
      rowHeaders
      columns={[
        { key: 'label', header: 'Rubrique' },
        { key: 'value', header: 'Détail', render: (row) => row.value },
      ]}
      rows={rows}
      getRowKey={(row) => row.label}
    />
  );
}

function ApplicationPanel({
  subject,
  eligibility,
  applications,
  campaign,
  sent,
  onSent,
}: {
  subject: Subject;
  eligibility: Settled<Eligibility>;
  applications: Settled<DataList<Application>>;
  campaign: Campaign | null | undefined;
  sent: boolean;
  onSent: () => void;
}) {
  // Candidatures indisponibles : l'éligibilité suffit à décider (elle refuse une seconde candidature).
  const mine = applications.ok
    ? applications.value.data.find(
        (item) => item.subject.ref === subject.ref && item.status !== 'withdrawn',
      )
    : undefined;
  const toApplications = <a href={PATHS.studentApplications}>Voir mes candidatures</a>;
  // Le formulaire a disparu : focus sur la confirmation (N-2).
  const sentRef = useRef<HTMLDivElement>(null);
  useFocusWhen(sent, sentRef);

  if (sent) {
    return (
      <Alert
        tone="success"
        ref={sentRef}
        title={`Votre candidature au sujet ${subject.ref} est enregistrée.`}
      >
        <p>
          L&apos;encadrant a reçu votre candidature. Vous serez prévenu de sa décision par un avis.
        </p>
        {toApplications}
      </Alert>
    );
  }
  if (mine) {
    return (
      <Alert
        tone="info"
        title={`Votre candidature\u00a0: ${APPLICATION_STATUS_LABELS[mine.status].toLowerCase()}`}
      >
        {mine.createdAt && <p>Envoyée le {formatDate(mine.createdAt)}.</p>}
        {mine.rejectionReason && <p>Motif&nbsp;: {keepRefs(mine.rejectionReason)}</p>}
        {toApplications}
      </Alert>
    );
  }
  // 404 : sujets pas encore publiés (ou plus de campagne) ; rien d'anormal pour l'étudiant.
  if (!eligibility.ok && isNotFound(eligibility.error)) {
    return (
      <Alert tone="info" title="Candidature impossible pour l’instant">
        <p>{keepRefs(errorMessage(eligibility.error))}</p>
        {toApplications}
      </Alert>
    );
  }
  if (!eligibility.ok) {
    return <LoadErrorAlert error={eligibility.error} title="Candidature indisponible" />;
  }
  if (!eligibility.value.eligible) {
    return (
      <Alert tone="warning" title="Vous ne pouvez pas candidater à ce sujet">
        <ul>
          {(eligibility.value.reasons ?? []).map((reason) => (
            <li key={reason}>{keepRefs(reason)}</li>
          ))}
        </ul>
        {toApplications}
      </Alert>
    );
  }
  return <ApplicationForm subject={subject} campaign={campaign} onSent={onSent} />;
}

/**
 * Formulaire de candidature, pour un étudiant qui peut candidater (éligibilité de l'API : dernière
 * année, candidatures ouvertes, non affecté) : le seul à qui rappeler le maximum (N-4).
 */
function ApplicationForm({
  subject,
  campaign,
  onSent,
}: {
  subject: Subject;
  campaign: Campaign | null | undefined;
  onSent: () => void;
}) {
  const [message, setMessage] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FormErrors>(NO_FORM_ERRORS);
  const conditions = subject.conditions;
  const form = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  // Envoi refusé : focus sur le champ en erreur, sinon sur le message de l'API (N-2).
  useErrorFocus(errors, form, errorRef);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setErrors(NO_FORM_ERRORS);
    try {
      await createApplication({
        subjectRef: subject.ref,
        ...(message.trim() ? { message: message.trim() } : {}),
        ...(conditions ? { conditionsAccepted: accepted } : {}),
      });
      onSent();
    } catch (error) {
      setErrors(formErrors(error, ['message', 'conditionsAccepted']));
      setPending(false);
    }
  };

  return (
    <form ref={form} aria-label={`Candidater au sujet ${subject.ref}`} noValidate onSubmit={submit}>
      <FormErrorAlert ref={errorRef} errors={errors} title="La candidature n'a pas été envoyée" />
      {campaign && (
        <p>
          <MaximumApplications campaign={campaign} />
        </p>
      )}
      <TextField
        multiline
        rows={4}
        label="Message à l'encadrant"
        name="message"
        hint={`Facultatif. Pourquoi ce sujet, et ce que vous avez déjà fait de proche. ${MESSAGE_MAX_LENGTH} caractères au maximum.`}
        maxLength={MESSAGE_MAX_LENGTH}
        value={message}
        onChange={(event) => setMessage(event.target.value)}
        error={errors.fields.message}
      />
      {conditions && (
        <TextField
          label="J'accepte les conditions particulières du sujet"
          name="conditionsAccepted"
          type="checkbox"
          hint={conditions}
          required
          checked={accepted}
          onChange={(event) => setAccepted(event.target.checked)}
          error={errors.fields.conditionsAccepted}
        />
      )}
      <Button type="submit" loading={pending}>
        Envoyer ma candidature
      </Button>
    </form>
  );
}
