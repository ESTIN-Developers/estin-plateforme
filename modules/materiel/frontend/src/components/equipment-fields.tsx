'use client';

import { TextField } from '@estin/shell-ui';
import { get } from '../api';
import { personLabel, todayInput } from '../format';
import { useLoaded } from '../hooks';
import { m } from '../i18n';
import type { Equipment, EquipmentState, Person } from '../types';
import { Select } from '../ui';
import { optionsOf } from './badges';
import { ReferenceSelect, useReferenceValues } from './reference-select';

export interface EquipmentValues {
  designation: string;
  reference: string;
  categoryId: string;
  locationId: string;
  state: EquipmentState | '';
  supplier: string;
  acquiredOn: string;
  currentUserId: string;
}

export const emptyEquipment = (designation = ''): EquipmentValues => ({
  designation,
  reference: '',
  categoryId: '',
  locationId: '',
  state: 'available',
  supplier: '',
  acquiredOn: '',
  currentUserId: '',
});

export const equipmentValues = (equipment: Equipment): EquipmentValues => ({
  designation: equipment.designation,
  reference: equipment.reference,
  categoryId: equipment.category.id,
  locationId: equipment.location.id,
  state: equipment.state,
  supplier: equipment.supplier ?? '',
  acquiredOn: equipment.acquiredOn ?? '',
  currentUserId: equipment.currentUser?.id ?? '',
});

export const EQUIPMENT_FIELDS = Object.keys(emptyEquipment());

const loadMembers = () => get<Person[]>('/assignable-members');

/** Champs d'E6, partagés par l'enregistrement, la modification et l'ajout d'une demande livrée. */
export function EquipmentFields({
  values,
  onChange,
  errors,
  currentUser,
}: {
  values: EquipmentValues;
  onChange: (values: EquipmentValues) => void;
  errors: Record<string, string>;
  /** Utilisateur actuel, proposé même s'il n'est plus membre actif. */
  currentUser?: Person | null | undefined;
}) {
  const references = useReferenceValues();
  const { state } = useLoaded(loadMembers);
  const members = state.status === 'ready' ? state.data : [];
  const people =
    currentUser && !members.some((member) => member.id === currentUser.id)
      ? [currentUser, ...members]
      : members;
  const set = (name: keyof EquipmentValues) => (value: string) =>
    onChange({ ...values, [name]: value });
  const text = (name: 'designation' | 'reference' | 'supplier' | 'acquiredOn') => ({
    name,
    value: values[name],
    onChange: (event: { target: { value: string } }) => set(name)(event.target.value),
    ...(errors[name] && { error: errors[name] }),
  });

  return (
    <>
      <TextField
        label={m.equipment.designation}
        required
        maxLength={150}
        {...text('designation')}
      />
      <TextField
        label={m.equipment.reference}
        required
        maxLength={50}
        autoComplete="off"
        {...text('reference')}
      />
      <ReferenceSelect
        label={m.equipment.category}
        name="categoryId"
        kind="category"
        value={values.categoryId}
        onChange={set('categoryId')}
        references={references}
        error={errors.categoryId}
      />
      <Select
        label={m.equipment.state}
        name="state"
        required
        options={optionsOf(m.equipment.states)}
        value={values.state}
        onChange={(event) => set('state')(event.target.value)}
        error={errors.state}
      />
      <ReferenceSelect
        label={m.equipment.location}
        name="locationId"
        kind="location"
        value={values.locationId}
        onChange={set('locationId')}
        references={references}
        error={errors.locationId}
      />
      <TextField label={m.equipment.supplier} maxLength={150} {...text('supplier')} />
      <TextField
        label={m.equipment.acquiredOn}
        type="date"
        max={todayInput()}
        {...text('acquiredOn')}
      />
      <Select
        label={m.equipment.currentUser}
        name="currentUserId"
        hint={m.equipment.assignHint}
        placeholder={m.common.none}
        options={people.map((person) => ({ value: person.id, label: personLabel(person) }))}
        value={values.currentUserId}
        onChange={(event) => set('currentUserId')(event.target.value)}
        error={errors.currentUserId}
      />
    </>
  );
}
