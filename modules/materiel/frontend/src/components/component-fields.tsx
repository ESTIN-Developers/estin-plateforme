'use client';

import { TextField } from '@estin/shell-ui';
import { todayInput } from '../format';
import { m } from '../i18n';
import type { Component } from '../types';
import { ReferenceSelect, useReferenceValues } from './reference-select';

export interface ComponentValues {
  name: string;
  typeId: string;
  storageId: string;
  quantity: string;
  threshold: string;
  enteredOn: string;
}

export const emptyComponent = (name = '', quantity = ''): ComponentValues => ({
  name,
  typeId: '',
  storageId: '',
  quantity,
  threshold: '',
  enteredOn: todayInput(),
});

export const componentValues = (component: Component): ComponentValues => ({
  name: component.name,
  typeId: component.type.id,
  storageId: component.storage.id,
  quantity: String(component.quantity),
  threshold: String(component.threshold),
  enteredOn: component.enteredOn,
});

/** Saisie numérique : vide → `null` (« obligatoire »), illisible → refusée par l'API. */
export const toNumber = (text: string): number | null =>
  text.trim() === '' ? null : Number(text.replace(',', '.'));

export const componentBody = (values: ComponentValues) => ({
  ...values,
  quantity: toNumber(values.quantity),
  threshold: toNumber(values.threshold),
});

export const COMPONENT_FIELDS = Object.keys(emptyComponent());

export function ComponentFields({
  values,
  onChange,
  errors,
}: {
  values: ComponentValues;
  onChange: (values: ComponentValues) => void;
  errors: Record<string, string>;
}) {
  const references = useReferenceValues();
  const input = (name: 'name' | 'quantity' | 'threshold' | 'enteredOn') => ({
    name,
    required: true,
    value: values[name],
    onChange: (event: { target: { value: string } }) =>
      onChange({ ...values, [name]: event.target.value }),
    ...(errors[name] && { error: errors[name] }),
  });
  return (
    <>
      <TextField label={m.components.name} maxLength={150} {...input('name')} />
      <ReferenceSelect
        label={m.components.type}
        name="typeId"
        kind="component_type"
        value={values.typeId}
        onChange={(typeId) => onChange({ ...values, typeId })}
        references={references}
        error={errors.typeId}
      />
      <TextField
        label={m.components.quantity}
        type="number"
        min={0}
        step={1}
        {...input('quantity')}
      />
      <TextField
        label={m.components.threshold}
        hint={m.components.thresholdHint}
        type="number"
        min={0}
        step={1}
        {...input('threshold')}
      />
      <ReferenceSelect
        label={m.components.storage}
        name="storageId"
        kind="storage"
        value={values.storageId}
        onChange={(storageId) => onChange({ ...values, storageId })}
        references={references}
        error={errors.storageId}
      />
      <TextField
        label={m.components.enteredOn}
        type="date"
        max={todayInput()}
        {...input('enteredOn')}
      />
    </>
  );
}
