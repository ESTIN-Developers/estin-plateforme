'use client';

import { useCallback, useRef, useState, type FormEvent } from 'react';
import { Alert, Button, TextField } from '../../../ui';
import {
  getCurrentCampaign,
  updateCurrentCampaign,
  type Campaign,
  type CampaignInput,
} from '../../../api';
import { FormErrorAlert, LoadErrorAlert } from '../../../components/error-alert';
import { NO_FORM_ERRORS, formErrors, type FormErrors } from '../../../errors';
import { CAMPAIGN_PHASE_LABELS, campaignYears } from '../../../format';
import { useErrorFocus, useFocusWhen } from '../../../submit-focus';
import { useApiData } from '../../../use-api-data';

type DateKey =
  'proposalsDeadline' | 'subjectsPublication' | 'applicationsOpening' | 'applicationsClosing';
type NumberKey = Exclude<keyof CampaignInput, DateKey | 'documentReplacementAllowed'>;

const DATES: { key: DateKey; label: string }[] = [
  { key: 'proposalsDeadline', label: 'Fin des propositions de sujets' },
  { key: 'subjectsPublication', label: 'Publication des sujets' },
  { key: 'applicationsOpening', label: 'Ouverture des candidatures' },
  { key: 'applicationsClosing', label: 'Clôture des candidatures' },
];

/** Règles de la campagne et leurs bornes (contrat `CampaignInput`). */
const NUMBERS: { key: NumberKey; label: string; min: number; max: number }[] = [
  {
    key: 'maxApplicationsPerStudent',
    label: 'Candidatures en attente par étudiant',
    min: 1,
    max: 5,
  },
  { key: 'minSubjectsPerTeacher', label: 'Sujets par enseignant au minimum', min: 1, max: 5 },
  { key: 'maxSubjectsPerTeacher', label: 'Sujets par enseignant au maximum', min: 1, max: 10 },
  { key: 'maxStudentsPerSubject', label: 'Étudiants par sujet au maximum', min: 1, max: 4 },
  { key: 'defenseDurationMinutes', label: "Durée d'une soutenance (minutes)", min: 30, max: 180 },
  { key: 'maxThesisSizeMb', label: 'Taille maximale du mémoire (Mo)', min: 1, max: 50 },
  { key: 'maxDocumentSizeMb', label: 'Taille maximale des autres pièces (Mo)', min: 1, max: 50 },
];

const FIELDS = [
  ...DATES.map((item) => item.key),
  ...NUMBERS.map((item) => item.key),
  'documentReplacementAllowed',
];

/** Valeurs du formulaire : les nombres restent du texte saisi jusqu'à l'envoi. */
type Values = Record<DateKey | NumberKey, string> & { documentReplacementAllowed: boolean };

function valuesOf(campaign: Campaign): Values {
  return {
    ...(Object.fromEntries(DATES.map(({ key }) => [key, campaign[key]])) as Record<
      DateKey,
      string
    >),
    ...(Object.fromEntries(NUMBERS.map(({ key }) => [key, String(campaign[key])])) as Record<
      NumberKey,
      string
    >),
    documentReplacementAllowed: campaign.documentReplacementAllowed,
  };
}

/** Corps de `updateCurrentCampaign` ; un nombre mal saisi est refusé par l'API sous son champ. */
function inputOf(values: Values): CampaignInput {
  return {
    ...(Object.fromEntries(DATES.map(({ key }) => [key, values[key]])) as Record<DateKey, string>),
    ...(Object.fromEntries(
      NUMBERS.map(({ key }) => [key, values[key].trim() === '' ? NaN : Number(values[key])]),
    ) as Record<NumberKey, number>),
    documentReplacementAllowed: values.documentReplacementAllowed,
  };
}

/** Calendrier et règles de la campagne en cours (lecture, puis enregistrement). */
export function CampaignSection() {
  const load = useCallback(() => getCurrentCampaign(), []);
  const { state } = useApiData(load);
  return (
    <section id="campagne">
      <h2>Campagne</h2>
      {state.status === 'loading' && <p>Chargement de la campagne…</p>}
      {state.status === 'error' && (
        <LoadErrorAlert error={state.error} title="Campagne indisponible" />
      )}
      {state.status === 'ready' && <CampaignForm campaign={state.data} />}
    </section>
  );
}

function CampaignForm({ campaign }: { campaign: Campaign }) {
  // Campagne enregistrée : la réponse de l'API (valeurs normalisées) remplace le formulaire.
  const [saved, setSaved] = useState(campaign);
  const [values, setValues] = useState<Values>(() => valuesOf(campaign));
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FormErrors>(NO_FORM_ERRORS);
  const [done, setDone] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  // Enregistrement : focus sur la confirmation, sinon sur le premier champ en erreur ou le
  // message de l'API (N-2).
  useFocusWhen(done, doneRef);
  useErrorFocus(errors, formRef, errorRef);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrors(NO_FORM_ERRORS);
    setDone(false);
    setPending(true);
    try {
      const updated = await updateCurrentCampaign(inputOf(values));
      setSaved(updated);
      setValues(valuesOf(updated));
      setDone(true);
    } catch (error) {
      setErrors(formErrors(error, FIELDS));
    } finally {
      setPending(false);
    }
  };

  return (
    <form
      ref={formRef}
      aria-label="Calendrier et règles de la campagne"
      noValidate
      onSubmit={submit}
    >
      <p>
        Campagne {campaignYears(saved.year)} · {saved.status === 'open' ? 'ouverte' : 'close'}
        {saved.currentPhase ? ` · phase\u00a0: ${CAMPAIGN_PHASE_LABELS[saved.currentPhase]}` : ''}.
      </p>
      {done && (
        <Alert tone="success" ref={doneRef}>
          Les paramètres de la campagne sont enregistrés. Les enseignants et les étudiants verront
          les nouvelles dates à leur prochaine page.
        </Alert>
      )}
      <FormErrorAlert ref={errorRef} errors={errors} title="La campagne n'a pas été enregistrée" />
      <fieldset>
        <legend>Calendrier</legend>
        {DATES.map(({ key, label }) => (
          <TextField
            key={key}
            label={label}
            name={key}
            type="date"
            required
            value={values[key]}
            onChange={(event) => setValues({ ...values, [key]: event.target.value })}
            error={errors.fields[key]}
          />
        ))}
      </fieldset>
      <fieldset>
        <legend>Règles</legend>
        {NUMBERS.map(({ key, label, min, max }) => (
          <TextField
            key={key}
            label={label}
            name={key}
            type="number"
            inputMode="numeric"
            required
            min={min}
            max={max}
            hint={`Entre ${min} et ${max}.`}
            value={values[key]}
            onChange={(event) => setValues({ ...values, [key]: event.target.value })}
            error={errors.fields[key]}
          />
        ))}
        <TextField
          label="Autoriser l'étudiant à remplacer son mémoire et son rapport de plagiat jusqu'à la programmation de la soutenance"
          name="documentReplacementAllowed"
          type="checkbox"
          checked={values.documentReplacementAllowed}
          onChange={(event) =>
            setValues({ ...values, documentReplacementAllowed: event.target.checked })
          }
          error={errors.fields.documentReplacementAllowed}
        />
      </fieldset>
      <Button type="submit" loading={pending}>
        Enregistrer la campagne
      </Button>
    </form>
  );
}
