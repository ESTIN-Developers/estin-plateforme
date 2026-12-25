'use client';

import { useState } from 'react';
import { Alert, Button, TextField, apiSend } from '@estin/shell-ui';
import { countOf } from '../lib/format';
import { apiPath } from '../lib/paths';
import { useSubmit } from '../lib/use-submit';
import { Form } from '../ui/form';
import type { ApplicationSettings } from './types';

/** Saisie libre : un texte qui n'est pas un nombre part tel quel et l'API le refuse. */
function limitOf(text: string) {
  if (text === '') return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : text;
}

export function LimitForm({
  settings,
  onDone,
}: {
  settings: ApplicationSettings;
  onDone: (message: string) => void;
}) {
  const [value, setValue] = useState(String(settings.maxApplications ?? ''));
  const saving = useSubmit();
  const fieldError = saving.fieldError('maxApplications');

  const save = () =>
    void saving.run(
      () =>
        apiSend<ApplicationSettings>('PUT', apiPath('/applications/settings'), {
          maxApplications: limitOf(value.trim()),
        }),
      ({ maxApplications }) =>
        onDone(
          maxApplications === null
            ? 'Limite retirée.'
            : `Limite enregistrée : ${countOf(maxApplications, 'candidature')} en attente par étudiant.`,
        ),
    );

  return (
    <Form submission={saving} onSubmit={save}>
      <TextField
        label="Candidatures en attente par étudiant"
        name="maxApplications"
        inputMode="numeric"
        hint="De 1 à 20. Laissez vide pour ne pas limiter ; les candidatures déjà envoyées sont conservées."
        value={value}
        onChange={(event) => setValue(event.target.value)}
        error={fieldError}
      />
      {saving.error && !fieldError && <Alert tone="error">{saving.error.message}</Alert>}
      <Button type="submit" variant="secondary" loading={saving.pending}>
        Enregistrer la limite
      </Button>
    </Form>
  );
}
