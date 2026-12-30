'use client';

import { useCallback, useState } from 'react';
import { PageHeader, type ModulePageProps } from '@estin/shell-ui';
import { get, patch, post } from '../api';
import {
  EQUIPMENT_FIELDS,
  EquipmentFields,
  emptyEquipment,
  equipmentValues,
} from '../components/equipment-fields';
import { useLoaded, useSubmission } from '../hooks';
import { m } from '../i18n';
import { goTo } from '../navigate';
import { paths } from '../paths';
import type { Equipment } from '../types';
import { Await, Form, LinkButton } from '../ui';

/** E6 : enregistrer un matériel (US04). */
export function NewEquipmentPage() {
  return (
    <>
      <PageHeader title={m.equipment.newTitle} />
      <EquipmentForm />
    </>
  );
}

export function EditEquipmentPage({ params }: ModulePageProps) {
  const id = params.id ?? '';
  const { state, reload } = useLoaded(useCallback(() => get<Equipment>(`/equipment/${id}`), [id]));
  return (
    <>
      <PageHeader title={m.equipment.editTitle} />
      <Await of={state} reload={reload}>
        {(equipment) => <EquipmentForm equipment={equipment} />}
      </Await>
    </>
  );
}

function EquipmentForm({ equipment }: { equipment?: Equipment }) {
  const [values, setValues] = useState(equipment ? equipmentValues(equipment) : emptyEquipment());
  const submission = useSubmission();
  const save = () =>
    submission.run(async () => {
      const saved = equipment
        ? await patch<Equipment>(`/equipment/${equipment.id}`, values)
        : await post<Equipment>('/equipment', values);
      goTo(paths.equipmentItem(saved.id), equipment ? 'updated' : 'created');
    }, EQUIPMENT_FIELDS);
  return (
    <Form
      grid
      submission={submission}
      onSubmit={() => void save()}
      submitLabel={m.common.save}
      secondary={
        <LinkButton href={equipment ? paths.equipmentItem(equipment.id) : paths.equipment}>
          {m.common.cancel}
        </LinkButton>
      }
    >
      <EquipmentFields
        values={values}
        onChange={setValues}
        errors={submission.fields}
        currentUser={equipment?.currentUser}
      />
    </Form>
  );
}
