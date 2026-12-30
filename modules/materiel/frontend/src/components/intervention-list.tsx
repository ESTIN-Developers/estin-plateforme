'use client';

import { useCallback, useState } from 'react';
import { get } from '../api';
import { NONE, formatDay, personLabel } from '../format';
import { useLoaded } from '../hooks';
import { m } from '../i18n';
import type { Intervention, Page } from '../types';
import { Await, Pagination, ResponsiveTable, css } from '../ui';

/** Historique des interventions d'un équipement ou d'une anomalie (US12). */
export function InterventionList({
  equipmentId,
  anomalyId,
  version = 0,
}: {
  equipmentId?: string;
  anomalyId?: string;
  /** Change après un ajout, pour relire la liste. */
  version?: number;
}) {
  const [page, setPage] = useState(1);
  const { state, reload } = useLoaded(
    useCallback(() => {
      void version;
      return get<Page<Intervention>>('/interventions', { equipmentId, anomalyId, page });
    }, [equipmentId, anomalyId, page, version]),
  );
  return (
    <Await of={state} reload={reload}>
      {(interventions) => (
        <>
          <ResponsiveTable
            caption={m.equipment.interventions}
            rows={interventions.data}
            rowKey={(row) => row.id}
            empty={m.equipment.noIntervention}
            columns={[
              { key: 'date', header: m.common.date, render: (row) => formatDay(row.performedOn) },
              {
                key: 'type',
                header: m.maintenance.interventionType,
                render: (row) => m.maintenance.types[row.type],
              },
              {
                key: 'description',
                header: m.maintenance.description,
                render: (row) => <span className={css.preserve}>{row.description}</span>,
              },
              {
                key: 'technician',
                header: m.maintenance.technician,
                render: (row) =>
                  row.provider ?? (row.technician ? personLabel(row.technician) : NONE),
              },
            ]}
          />
          <Pagination
            label={m.equipment.interventions}
            page={interventions.pagination}
            onChange={setPage}
          />
        </>
      )}
    </Await>
  );
}
