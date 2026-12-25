'use client';

import { useState } from 'react';
import { Select } from '../ui/select';
import styles from '../ui/ui.module.css';
import { APPLICATION_STATUS_LABELS } from './labels';
import type { Application } from './types';

function subjectOptions(applications: Application[]) {
  const titles = new Map(applications.map((a) => [a.subjectId, a.subjectTitle]));
  return [
    { value: '', label: 'Tous les sujets' },
    ...[...titles]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'fr')),
  ];
}

function statusOptions(applications: Application[]) {
  return [
    { value: '', label: `Toutes (${applications.length})` },
    ...Object.entries(APPLICATION_STATUS_LABELS).map(([value, { label }]) => ({
      value,
      label: `${label} (${applications.filter((a) => a.status === value).length})`,
    })),
  ];
}

/** Filtres par sujet et par état d'une liste de candidatures : les champs et les lignes retenues. */
export function useApplicationFilters(
  applications: Application[],
  { initialStatus = '', bySubject }: { initialStatus?: string; bySubject: boolean },
) {
  const [status, setStatus] = useState(initialStatus);
  const [subjectId, setSubjectId] = useState('');
  const ofSubject = applications.filter((a) => !subjectId || a.subjectId === subjectId);
  return {
    status,
    rows: ofSubject.filter((a) => !status || a.status === status),
    fields: (
      <div className={styles.filters}>
        {bySubject && (
          <Select
            label="Sujet"
            name="subjectId"
            value={subjectId}
            onChange={(event) => setSubjectId(event.target.value)}
            options={subjectOptions(applications)}
          />
        )}
        <Select
          label="État"
          name="status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          options={statusOptions(ofSubject)}
        />
      </div>
    ),
  };
}
