'use client';

import { useCallback, useId, useRef, useState, type FormEvent } from 'react';
import { Alert, Button, DataTable, TextField } from '../../../ui';
import {
  getDefenseAvailability,
  listJuryEligibility,
  setJuryEligibility,
  type JuryEligibility,
  type Person,
} from '../../../api';
import { FormErrorAlert, LoadErrorAlert } from '../../../components/error-alert';
import { NO_FORM_ERRORS, referentialFormErrors, type FormErrors } from '../../../errors';
import { EMPTY, personName } from '../../../format';
import { optional } from '../../../settle';
import { useErrorFocus, useFocusWhen } from '../../../submit-focus';
import { useApiData } from '../../../use-api-data';

/** Erreurs de `setJuryEligibility` : identifiant (chemin) et corps. */
const ELIGIBILITY_FIELDS = { 'path.teacherId': 'teacherId', allowed: 'allowed' } as const;

/** Champ « Enseignant » laissé vide. */
const TEACHER_REQUIRED = "Saisissez l'identifiant de l'enseignant (ens-NNNN).";

/** « Karim Benali », sinon l'identifiant (messages et libellés des boutons). */
const teacherName = (teacherId: string, names: Map<string, Person>) =>
  personName(names.get(teacherId)) ?? teacherId;

const decisionMessage = (name: string, allowed: boolean) =>
  allowed ? `${name} est autorisé à siéger aux jurys.` : `${name} est retiré des jurys.`;

/**
 * Enseignants autorisés ou non à siéger aux jurys. L'API n'enregistre que les décisions (un
 * enseignant sans décision est autorisé), chacune avec les noms de l'enseignant. La liste proposée
 * dans le formulaire vient des jurés possibles de la programmation (`getDefenseAvailability`), qui ne
 * comptent que les enseignants autorisés ; sans réponse du référentiel, l'identifiant suffit.
 */
export function JuriesSection() {
  const load = useCallback(
    () =>
      Promise.all([listJuryEligibility(), optional(getDefenseAvailability())]).then(
        ([eligibility, availability]) => ({
          rows: eligibility.data,
          jurors: availability?.jurors ?? [],
        }),
      ),
    [],
  );
  const { state, reload } = useApiData(load);
  const [pending, setPending] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [errors, setErrors] = useState<FormErrors | null>(null);
  const jurorsId = useId();
  // Décision enregistrée ou refusée : focus sur le message (N-2).
  const doneRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  useFocusWhen(done, doneRef);
  useErrorFocus(errors, null, errorRef);

  // Noms connus : enseignants des décisions (y compris ceux qui sont retirés), puis jurés possibles.
  const names = new Map<string, Person>(
    state.status === 'ready'
      ? [
          ...state.data.rows.map((row): [string, Person] => [row.teacherId, row.teacher]),
          ...state.data.jurors.map((juror): [string, Person] => [juror.id, juror]),
        ]
      : [],
  );
  const jurors = state.status === 'ready' ? state.data.jurors : [];

  const clear = () => {
    setDone(null);
    setErrors(null);
  };

  const decided = (saved: JuryEligibility) => {
    const name = personName(saved.teacher) ?? teacherName(saved.teacherId, names);
    setDone(decisionMessage(name, saved.allowed));
    reload();
  };

  const toggle = async (row: JuryEligibility) => {
    clear();
    setPending(row.teacherId);
    try {
      const saved = await setJuryEligibility(row.teacherId, { allowed: !row.allowed });
      decided(saved);
    } catch (error) {
      setErrors(referentialFormErrors(error));
    } finally {
      setPending(null);
    }
  };

  return (
    <section id="jurys">
      <h2>Jurys</h2>
      <p>
        Seuls les enseignants autorisés peuvent être président ou examinateur. Un enseignant sans
        décision enregistrée est autorisé&#x202f;; tout encadrant siège au jury de ses étudiants.
        Retirer un enseignant ne change pas les soutenances déjà programmées.
      </p>
      {done && (
        <Alert tone="success" ref={doneRef}>
          {done}
        </Alert>
      )}
      {errors && (
        <FormErrorAlert
          ref={errorRef}
          errors={errors}
          title="La décision n'a pas été enregistrée"
        />
      )}
      {state.status === 'loading' && <p>Chargement des jurys…</p>}
      {state.status === 'error' && (
        <LoadErrorAlert error={state.error} title="Jurys indisponibles" />
      )}
      {state.status === 'ready' && (
        <DataTable<JuryEligibility>
          caption="Décisions enregistrées"
          columns={[
            {
              key: 'name',
              header: 'Enseignant',
              render: (row) => personName(names.get(row.teacherId)) ?? EMPTY,
            },
            { key: 'teacherId', header: 'Identifiant', nowrap: true },
            { key: 'allowed', header: 'Autorisé', render: (row) => (row.allowed ? 'Oui' : 'Non') },
            {
              key: 'action',
              header: 'Action',
              render: (row) => {
                const name = teacherName(row.teacherId, names);
                return (
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={pending === row.teacherId}
                    disabled={pending !== null}
                    aria-label={
                      row.allowed ? `Retirer ${name} des jurys` : `Autoriser ${name} aux jurys`
                    }
                    onClick={() => void toggle(row)}
                  >
                    {row.allowed ? 'Retirer des jurys' : 'Autoriser'}
                  </Button>
                );
              },
            },
          ]}
          rows={state.data.rows}
          getRowKey={(row) => row.teacherId}
          emptyMessage="Aucune décision enregistrée&nbsp;: tous les enseignants peuvent siéger aux jurys."
        />
      )}
      <datalist id={jurorsId}>
        {jurors.map((juror) => (
          <option key={juror.id} value={juror.id} label={personName(juror) ?? juror.id} />
        ))}
      </datalist>
      <DecisionForm listId={jurorsId} onStart={clear} onDecided={decided} />
    </section>
  );
}

/** Décision pour un enseignant donné par son identifiant (sans décision enregistrée). */
function DecisionForm({
  listId,
  onStart,
  onDecided,
}: {
  listId: string;
  onStart: () => void;
  onDecided: (saved: JuryEligibility) => void;
}) {
  const [teacherId, setTeacherId] = useState('');
  const [allowed, setAllowed] = useState(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FormErrors>(NO_FORM_ERRORS);
  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  useErrorFocus(errors, formRef, errorRef);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onStart();
    const id = teacherId.trim();
    // Sans identifiant, l'adresse de l'API serait incomplète : le champ est signalé sans appel.
    if (id === '') {
      setErrors({ ...NO_FORM_ERRORS, fields: { teacherId: TEACHER_REQUIRED } });
      return;
    }
    setErrors(NO_FORM_ERRORS);
    setPending(true);
    try {
      onDecided(await setJuryEligibility(id, { allowed }));
    } catch (error) {
      setErrors(referentialFormErrors(error, ELIGIBILITY_FIELDS));
    } finally {
      setPending(false);
    }
  };

  return (
    <form ref={formRef} aria-label="Décider pour un enseignant" noValidate onSubmit={submit}>
      <h3>Décider pour un enseignant</h3>
      <FormErrorAlert ref={errorRef} errors={errors} title="La décision n'a pas été enregistrée" />
      <TextField
        label="Enseignant"
        name="teacherId"
        required
        list={listId}
        maxLength={40}
        hint="Identifiant ens-NNNN&#x202f;; la liste propose les enseignants autorisés du référentiel."
        value={teacherId}
        onChange={(event) => setTeacherId(event.target.value)}
        error={errors.fields.teacherId}
      />
      <TextField
        label="Autorisé à siéger aux jurys"
        name="allowed"
        type="checkbox"
        checked={allowed}
        onChange={(event) => setAllowed(event.target.checked)}
        error={errors.fields.allowed}
      />
      <Button type="submit" variant="secondary" loading={pending}>
        Enregistrer la décision
      </Button>
    </form>
  );
}
