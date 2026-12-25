'use client';

import { useRef, useState } from 'react';
import { Alert, Button, type ButtonVariant } from '@estin/shell-ui';
import { pdfProblem, uploadPdf } from '../lib/pdf';
import { useSubmit } from '../lib/use-submit';
import { Field } from './field';
import { Form } from './form';

/** Dépôt d'un PDF (champ multipart `file`), vérifié avant l'envoi. */
export function PdfUpload({
  label,
  hint,
  submitLabel,
  variant,
  path,
  onUploaded,
}: {
  label: string;
  /** Conséquence du dépôt, après la limite de taille. */
  hint?: string | undefined;
  submitLabel: string;
  variant: ButtonVariant;
  /** Route de dépôt de l'API. */
  path: string;
  onUploaded: () => void;
}) {
  const submission = useSubmit();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string>();
  const refused = submission.fieldError('file');

  const send = () => {
    const file = input.current?.files?.[0];
    const found = file ? pdfProblem(file) : 'Choisissez un fichier PDF.';
    setProblem(found);
    if (!file || found) {
      input.current?.focus();
      return;
    }
    void submission.run(
      () => uploadPdf(path, file),
      () => {
        if (input.current) input.current.value = '';
        onUploaded();
      },
    );
  };

  return (
    <Form submission={submission} onSubmit={send}>
      <Field
        label={label}
        name="file"
        hint={['PDF, 20 Mio au plus.', hint].filter(Boolean).join(' ')}
        error={problem ?? refused}
      >
        {(control) => (
          <input
            {...control}
            ref={input}
            type="file"
            accept="application/pdf,.pdf"
            disabled={submission.pending}
            onChange={(event) => {
              const file = event.target.files?.[0];
              setProblem(file && pdfProblem(file));
              submission.reset();
            }}
          />
        )}
      </Field>
      {submission.error && !refused && <Alert tone="error">{submission.error.message}</Alert>}
      <Button type="submit" variant={variant} loading={submission.pending}>
        {submitLabel}
      </Button>
    </Form>
  );
}
