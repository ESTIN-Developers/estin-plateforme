'use client';

import { useCallback, useState } from 'react';
import { PageHeader, type ModulePageProps } from '@estin/shell-ui';
import { get } from '../api';
import { StateBadge } from '../components/badges';
import { InterventionList } from '../components/intervention-list';
import { LabelCard } from '../components/label-card';
import { Notice } from '../components/notice';
import { NONE, formatDay, formatInstant, personLabel } from '../format';
import { useLoaded } from '../hooks';
import { fill, m } from '../i18n';
import { useMe } from '../lab/lab-frame';
import { paths } from '../paths';
import type { Equipment, EquipmentMovement, Page } from '../types';
import { Await, Facts, LinkButton, Pagination, ResponsiveTable, Section, css } from '../ui';

/** E7 : fiche, étiquette, historique et interventions selon le rôle (US06, US07, US12). */
export function EquipmentPage({ params }: ModulePageProps) {
  const id = params.id ?? '';
  const me = useMe();
  const { state, reload } = useLoaded(useCallback(() => get<Equipment>(`/equipment/${id}`), [id]));
  return (
    <Await of={state} reload={reload}>
      {(equipment) => (
        <>
          <PageHeader
            title={`${equipment.designation} · ${equipment.reference}`}
            actions={
              me.can('manageEquipment') && (
                <LinkButton href={paths.editEquipment(id)}>{m.common.edit}</LinkButton>
              )
            }
          />
          <Notice messages={{ created: m.equipment.created, updated: m.equipment.updated }} />
          <div className={me.can('manageEquipment') ? css.split : undefined}>
            <div>
              <div className={css.panel}>
                <Facts
                  items={[
                    [m.equipment.reference, equipment.reference],
                    [m.equipment.category, equipment.category.label],
                    [m.equipment.location, equipment.location.label],
                    [m.equipment.state, <StateBadge key="state" state={equipment.state} />],
                    [m.equipment.currentUser, personLabel(equipment.currentUser)],
                    [m.equipment.supplier, equipment.supplier ?? NONE],
                    [m.equipment.acquiredOn, formatDay(equipment.acquiredOn)],
                  ]}
                />
                {me.can('reportAnomalies') && equipment.state !== 'retired' && (
                  <div className={css.cardActions}>
                    <LinkButton href={`${paths.reportAnomaly}?equipement=${id}`}>
                      {m.equipment.report}
                    </LinkButton>
                  </div>
                )}
              </div>
              {me.can('viewEquipmentHistory') && <Movements equipmentId={id} />}
              {me.can('manageMaintenance') && (
                <Section title={m.equipment.interventions}>
                  <InterventionList equipmentId={id} />
                </Section>
              )}
            </div>
            {me.can('manageEquipment') && <LabelCard equipmentId={id} />}
          </div>
        </>
      )}
    </Await>
  );
}

function Movements({ equipmentId }: { equipmentId: string }) {
  const [page, setPage] = useState(1);
  const { state, reload } = useLoaded(
    useCallback(
      () => get<Page<EquipmentMovement>>(`/equipment/${equipmentId}/movements`, { page }),
      [equipmentId, page],
    ),
  );
  return (
    <Section title={m.equipment.history}>
      <Await of={state} reload={reload}>
        {(movements) => (
          <>
            <ResponsiveTable
              caption={m.equipment.history}
              rows={movements.data}
              rowKey={(row) => row.id}
              empty={m.equipment.noHistory}
              columns={[
                {
                  key: 'date',
                  header: m.common.date,
                  render: (row) => formatInstant(row.createdAt),
                },
                {
                  key: 'type',
                  header: m.equipment.movementType,
                  render: (row) => m.equipment.movements[row.type],
                },
                {
                  key: 'user',
                  header: m.equipment.movementUser,
                  render: (row) => personLabel(row.user),
                },
                {
                  key: 'place',
                  header: m.equipment.movementPlace,
                  render: (row) =>
                    row.to ? fill(m.equipment.moved, { from: row.from ?? NONE, to: row.to }) : NONE,
                },
                {
                  key: 'author',
                  header: m.common.author,
                  render: (row) => personLabel(row.author),
                },
              ]}
            />
            <Pagination
              label={m.equipment.history}
              page={movements.pagination}
              onChange={setPage}
            />
          </>
        )}
      </Await>
    </Section>
  );
}
