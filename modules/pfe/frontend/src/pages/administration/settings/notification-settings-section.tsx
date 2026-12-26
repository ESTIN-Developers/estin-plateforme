'use client';

import { useCallback, useRef, useState, type FormEvent } from 'react';
import { Alert, Button, DataTable, TextField } from '../../../ui';
import {
  getNotificationSettings,
  updateNotificationSettings,
  type NotificationSettingKey,
  type NotificationSettings,
} from '../../../api';
import { FormErrorAlert, LoadErrorAlert } from '../../../components/error-alert';
import { NO_FORM_ERRORS, formErrors, type FormErrors } from '../../../errors';
import { useErrorFocus, useFocusWhen } from '../../../submit-focus';
import { useApiData } from '../../../use-api-data';
import { NOTIFICATION_SETTINGS } from '../labels';

type Enabled = Record<NotificationSettingKey, boolean>;

const enabledOf = (settings: NotificationSettings): Enabled =>
  Object.fromEntries(
    NOTIFICATION_SETTINGS.map(({ key }) => [
      key,
      settings.events.find((event) => event.key === key)?.enabled ?? true,
    ]),
  ) as Enabled;

/**
 * Chemins des erreurs de `updateNotificationSettings` (`events[<rang>]`, `events[<rang>].key`,
 * `events[<rang>].enabled`) → case de l'événement envoyé à ce rang. `events` seul va dans l'Alert.
 */
const SETTING_FIELDS: Readonly<Record<string, string>> = Object.fromEntries(
  NOTIFICATION_SETTINGS.flatMap(({ key }, index) =>
    ['', '.key', '.enabled'].map((suffix) => [`events[${index}]${suffix}`, key]),
  ),
);

/**
 * Réglages des avis : les 13 événements réglables, dans l'ordre du contrat. Le module n'envoie pas
 * de courriel ; le rappel de pièce manquante (`RAPPEL_PIECE`) n'est pas réglable.
 */
export function NotificationSettingsSection() {
  const load = useCallback(() => getNotificationSettings(), []);
  const { state } = useApiData(load);
  return (
    <section id="avis">
      <h2>Avis</h2>
      <p>
        Chaque événement coché crée un avis sur la plateforme pour ses destinataires&#x202f;; le
        module n&apos;envoie pas de courriel. Le rappel de pièce manquante, envoyé depuis le suivi
        des dossiers, donne toujours lieu à un avis&nbsp;: il n&apos;est pas réglable.
      </p>
      {state.status === 'loading' && <p>Chargement des réglages des avis…</p>}
      {state.status === 'error' && (
        <LoadErrorAlert error={state.error} title="Réglages des avis indisponibles" />
      )}
      {state.status === 'ready' && <SettingsForm settings={state.data} />}
    </section>
  );
}

function SettingsForm({ settings }: { settings: NotificationSettings }) {
  const [enabled, setEnabled] = useState<Enabled>(() => enabledOf(settings));
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FormErrors>(NO_FORM_ERRORS);
  const [done, setDone] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  // Enregistrement : focus sur la confirmation, ou sur le champ (le message) en erreur (N-2).
  useFocusWhen(done, doneRef);
  useErrorFocus(errors, formRef, errorRef);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrors(NO_FORM_ERRORS);
    setDone(false);
    setPending(true);
    try {
      // Les 13 événements, dans l'ordre du contrat ; la réponse (réglages enregistrés) remplace
      // les cases.
      const saved = await updateNotificationSettings({
        events: NOTIFICATION_SETTINGS.map(({ key }) => ({ key, enabled: enabled[key] })),
      });
      setEnabled(enabledOf(saved));
      setDone(true);
    } catch (error) {
      setErrors(formErrors(error, SETTING_FIELDS));
    } finally {
      setPending(false);
    }
  };

  return (
    <form ref={formRef} aria-label="Réglages des avis" noValidate onSubmit={submit}>
      {done && (
        <Alert tone="success" ref={doneRef}>
          Les réglages des avis sont enregistrés.
        </Alert>
      )}
      <FormErrorAlert
        ref={errorRef}
        errors={errors}
        title="Les réglages n'ont pas été enregistrés"
      />
      <DataTable<(typeof NOTIFICATION_SETTINGS)[number]>
        caption="Événements et destinataires"
        columns={[
          {
            key: 'event',
            header: 'Événement',
            render: (row) => (
              <TextField
                label={row.label}
                name={row.key}
                type="checkbox"
                checked={enabled[row.key]}
                onChange={(event) => setEnabled({ ...enabled, [row.key]: event.target.checked })}
                error={errors.fields[row.key]}
              />
            ),
          },
          { key: 'recipients', header: 'Destinataires' },
          {
            key: 'note',
            header: 'Remarque',
            render: (row) =>
              row.noRecipient
                ? "Aucun destinataire aujourd'hui\u00a0: le module ne sait pas encore lister le personnel de la scolarité. Réglage sans effet."
                : '',
          },
        ]}
        rows={NOTIFICATION_SETTINGS}
        getRowKey={(row) => row.key}
      />
      <Button type="submit" variant="secondary" loading={pending}>
        Enregistrer les avis
      </Button>
    </form>
  );
}
