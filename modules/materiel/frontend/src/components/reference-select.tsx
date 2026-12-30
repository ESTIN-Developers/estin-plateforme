'use client';

import { useCallback, useState } from 'react';
import { Button, TextField } from '@estin/shell-ui';
import { get, post } from '../api';
import { errorMessage, useLoaded } from '../hooks';
import { m } from '../i18n';
import type { ReferenceKind, ReferenceValue } from '../types';
import { Select, css } from '../ui';

const loadAll = () => get<ReferenceValue[]>('/reference-values');

/** Listes de valeurs (catégories, lieux…), chargées une fois pour tout un formulaire. */
export function useReferenceValues() {
  const { state, reload } = useLoaded(loadAll);
  const options = useCallback(
    (kind: ReferenceKind) =>
      (state.status === 'ready' ? state.data : [])
        .filter((value) => value.kind === kind)
        .map((value) => ({ value: value.id, label: value.label })),
    [state],
  );
  return { state, options, reload };
}

/** Liste de valeurs que les responsables complètent sans quitter le formulaire. */
export function ReferenceSelect({
  label,
  name,
  kind,
  value,
  onChange,
  references,
  error,
}: {
  label: string;
  name: string;
  kind: ReferenceKind;
  value: string;
  onChange: (id: string) => void;
  references: ReturnType<typeof useReferenceValues>;
  error?: string | undefined;
}) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string>();

  const add = async () => {
    try {
      const created = await post<ReferenceValue>('/reference-values', { kind, label: text });
      references.reload();
      onChange(created.id);
      setAdding(false);
      setText('');
      setProblem(undefined);
    } catch (failure) {
      setProblem(errorMessage(failure));
    }
  };

  return (
    <Select
      label={label}
      name={name}
      required
      placeholder={m.common.choose}
      options={references.options(kind)}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      error={error}
      extra={
        adding ? (
          <div className={css.inline}>
            <TextField
              label={m.common.newValue}
              name={`${name}-nouvelle`}
              maxLength={80}
              value={text}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                // Entrée ajoute la valeur, au lieu d'envoyer le formulaire qui l'entoure.
                if (event.key !== 'Enter') return;
                event.preventDefault();
                void add();
              }}
              {...(problem && { error: problem })}
            />
            <Button size="sm" variant="secondary" onClick={() => void add()}>
              {m.common.add}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setAdding(false)}>
              {m.common.cancel}
            </Button>
          </div>
        ) : (
          <button
            type="button"
            className={css.addValue}
            aria-label={`${m.common.addValue} : ${label}`}
            onClick={() => setAdding(true)}
          >
            {m.common.addValue}
          </button>
        )
      }
    />
  );
}
