'use client';

import { useEffect, useState } from 'react';
import { Alert, Button, apiSend } from '@estin/shell-ui';
import { countOf } from '../lib/format';
import { apiPath } from '../lib/paths';
import { useSubmit } from '../lib/use-submit';
import { Form } from '../ui/form';
import { TextArea } from '../ui/text-area';

/** Bornes du contrat (`ApplicationRequest`), comptées comme par l'API : en caractères. */
const MOTIVATION = { min: 30, max: 2000 };

/** La valeur une fois la saisie interrompue : un lecteur d'écran n'annonce pas chaque frappe. */
function useSettled(value: string, delay = 800) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

function remaining(motivation: string) {
  const length = [...motivation.trim()].length;
  return length < MOTIVATION.min
    ? `Encore ${countOf(MOTIVATION.min - length, 'caractère')} au minimum.`
    : `${countOf(MOTIVATION.max - length, 'caractère restant', 'caractères restants')}.`;
}

export function ApplyForm({
  subjectId,
  onDone,
}: {
  subjectId: string;
  /** La candidature est envoyée : message à afficher. */
  onDone: (message: string) => void;
}) {
  const [motivation, setMotivation] = useState('');
  const sending = useSubmit();
  const count = remaining(motivation);
  const announced = useSettled(count);
  const fieldError = sending.fieldError('motivation');

  const send = () =>
    void sending.run(
      () => apiSend('POST', apiPath('/applications'), { subjectId, motivation }),
      () => onDone('Candidature envoyée. L’encadrant a été prévenu.'),
    );

  return (
    <Form submission={sending} onSubmit={send}>
      <TextArea
        label="Message de motivation"
        name="motivation"
        hint={`De 30 à 2 000 caractères ; l’encadrant le lira avant de décider. ${count}`}
        required
        rows={6}
        maxLength={MOTIVATION.max}
        value={motivation}
        onChange={(event) => setMotivation(event.target.value)}
        error={fieldError}
      />
      <p role="status" className="ds-visually-hidden">
        {motivation && announced}
      </p>
      {sending.error && !fieldError && <Alert tone="error">{sending.error.message}</Alert>}
      <Button type="submit" loading={sending.pending}>
        Envoyer ma candidature
      </Button>
    </Form>
  );
}
