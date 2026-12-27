'use client';

import { useId, useState } from 'react';
import { Alert, Button, TextField, apiSend } from '@estin/shell-ui';
import { apiPath, openPage } from '../lib/paths';
import { useSubmit } from '../lib/use-submit';
import { Checkbox } from '../ui/checkbox';
import { Form } from '../ui/form';
import { LinkButton } from '../ui/link-button';
import { Select } from '../ui/select';
import { TextArea } from '../ui/text-area';
import styles from '../ui/ui.module.css';
import css from './internships.module.css';
import { COUNTRY_OPTIONS, HOME_COUNTRY } from './model';
import type { Internship, InternshipContent } from './types';

const EMPTY: InternshipContent = {
  organizationName: '',
  organizationAddress: '',
  organizationCountry: HOME_COUNTRY,
  representativeName: '',
  organizationPhone: '',
  organizationEmail: '',
  coSupervisorName: '',
  coSupervisorPosition: '',
  coSupervisorEmail: '',
  coSupervisorPhone: '',
  topic: '',
  workProgram: '',
  startsOn: '',
  endsOn: '',
  confidentialReport: false,
};

/** Les seuls champs que l'API accepte en retour. */
const contentOf = (source: Internship): InternshipContent => ({
  organizationName: source.organizationName,
  organizationAddress: source.organizationAddress,
  organizationCountry: source.organizationCountry,
  representativeName: source.representativeName,
  organizationPhone: source.organizationPhone,
  organizationEmail: source.organizationEmail,
  coSupervisorName: source.coSupervisorName,
  coSupervisorPosition: source.coSupervisorPosition,
  coSupervisorEmail: source.coSupervisorEmail,
  coSupervisorPhone: source.coSupervisorPhone,
  topic: source.topic,
  workProgram: source.workProgram,
  startsOn: source.startsOn,
  endsOn: source.endsOn,
  confidentialReport: source.confidentialReport,
});

/** La déclaration du stage ; sans `internship`, elle en envoie une nouvelle. */
export function InternshipForm({ internship }: { internship?: Internship }) {
  const [values, setValues] = useState(() => (internship ? contentOf(internship) : EMPTY));
  const [saved, setSaved] = useState(false);
  const saving = useSubmit();
  const confidentialHintId = useId();

  const set = (change: Partial<InternshipContent>) =>
    setValues((current) => ({ ...current, ...change }));

  const field = (name: Exclude<keyof InternshipContent, 'confidentialReport'>) => ({
    name,
    value: values[name],
    error: saving.fieldError(name),
    onChange: ({ target }: { target: { value: string } }) => set({ [name]: target.value }),
  });

  const save = () =>
    void saving.run(
      () =>
        internship
          ? apiSend<Internship>('PUT', apiPath(`/internships/${internship.id}`), values)
          : apiSend<Internship>('POST', apiPath('/internships'), values),
      ({ id }) => {
        // La page se charge : un second envoi serait refusé.
        setSaved(true);
        openPage(`/stages/${id}`);
      },
    );

  return (
    <Form submission={saving} onSubmit={save}>
      <fieldset className={css.group}>
        <legend>Organisme d’accueil</legend>
        <TextField
          label="Nom de l’organisme"
          required
          maxLength={200}
          autoComplete="organization"
          {...field('organizationName')}
        />
        <TextField
          label="Adresse"
          required
          maxLength={500}
          autoComplete="street-address"
          {...field('organizationAddress')}
        />
        <Select label="Pays" required options={COUNTRY_OPTIONS} {...field('organizationCountry')} />
        {values.organizationCountry !== HOME_COUNTRY && (
          <Alert tone="warning">
            Stage à l’étranger : il n’est validé qu’avec un accord de partenariat signé au préalable
            entre l’ESTIN et l’organisme (art. 2 de la convention).
          </Alert>
        )}
        <TextField
          label="Représenté par"
          hint="Nom et fonction de la personne qui signe la convention pour l’organisme."
          required
          maxLength={200}
          {...field('representativeName')}
        />
        <TextField
          label="Téléphone / fax"
          type="tel"
          maxLength={30}
          autoComplete="tel"
          {...field('organizationPhone')}
        />
        <TextField
          label="E-mail de l’organisme"
          type="email"
          maxLength={254}
          {...field('organizationEmail')}
        />
      </fieldset>
      <fieldset className={css.group}>
        <legend>Co-encadrant et programme de travail</legend>
        <TextField
          label="Nom et prénom du co-encadrant"
          hint="La personne que l’organisme désigne pour vous encadrer."
          required
          maxLength={120}
          {...field('coSupervisorName')}
        />
        <TextField
          label="Fonction du co-encadrant"
          maxLength={120}
          {...field('coSupervisorPosition')}
        />
        <TextField
          label="E-mail du co-encadrant"
          type="email"
          required
          maxLength={254}
          {...field('coSupervisorEmail')}
        />
        <TextField
          label="Téléphone du co-encadrant"
          type="tel"
          maxLength={30}
          {...field('coSupervisorPhone')}
        />
        <TextField label="Thème du stage" required maxLength={200} {...field('topic')} />
        <TextArea
          label="Programme de travail"
          hint="Établi avec votre encadrant académique et le co-encadrant de l’organisme (20 à 3000 caractères)."
          required
          rows={6}
          maxLength={3000}
          {...field('workProgram')}
        />
        <Checkbox
          label="Le rapport de stage est confidentiel"
          name="confidentialReport"
          aria-describedby={confidentialHintId}
          checked={values.confidentialReport}
          onChange={(event) => set({ confidentialReport: event.target.checked })}
        />
        <p id={confidentialHintId} className={styles.muted}>
          Il reste accessible aux enseignants de l’ESTIN pour l’évaluation (art. 9 de la
          convention).
        </p>
      </fieldset>
      <fieldset className={css.group}>
        <legend>Période</legend>
        <TextField
          label="Date de début"
          type="date"
          hint="Le stage dure de quatre à six mois, dernier jour compris : du 1er février au 31 mai, c’est quatre mois."
          required
          {...field('startsOn')}
        />
        <TextField label="Date de fin" type="date" required {...field('endsOn')} />
      </fieldset>
      {saving.error && <Alert tone="error">{saving.error.message}</Alert>}
      <div className={styles.actions}>
        <Button type="submit" loading={saving.pending || saved}>
          {internship ? 'Enregistrer les modifications' : 'Envoyer la déclaration'}
        </Button>
        <LinkButton to={internship ? `/stages/${internship.id}` : '/stages'} variant="ghost">
          Annuler
        </LinkButton>
      </div>
    </Form>
  );
}
