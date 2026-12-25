'use client';

import { useCallback, useEffect, useState } from 'react';
import { DataTable, apiGet, type ApiClientError } from '@estin/shell-ui';
import type { Application } from '../applications/types';
import { countOf } from '../lib/format';
import { toApiError, type Resource } from '../lib/use-api';
import { Loaded } from '../ui/page-states';
import styles from '../ui/ui.module.css';
import type { Assignment } from './types';

/** Le PFE se fait en 3e année du second cycle. */
const FINAL_YEAR = '3CS';

/** Champs de la fiche `Student` du référentiel utilisés ici. */
interface Student {
  id: string;
  registrationNumber: string;
  firstName: string;
  lastName: string;
}
interface StudentPage {
  data: Student[];
  pagination: { totalPages: number };
}

async function loadFinalYear(): Promise<Student[]> {
  const students: Student[] = [];
  for (let page = 1, totalPages = 1; page <= totalPages; page++) {
    const answer = await apiGet<StudentPage>(
      `/api/v1/core-data/students?level=${FINAL_YEAR}&status=enrolled&page=${page}&pageSize=100`,
    );
    students.push(...answer.data);
    totalPages = answer.pagination.totalPages;
  }
  return students;
}

/** Tous les inscrits de dernière année : la liste du référentiel est paginée. */
function useFinalYear(): Resource<Student[]> {
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<{ data?: Student[]; error?: ApiClientError }>({});

  useEffect(() => {
    let current = true;
    loadFinalYear().then(
      (data) => {
        if (current) setAnswer({ data });
      },
      (error: unknown) => {
        if (current) setAnswer({ error: toApiError(error) });
      },
    );
    return () => {
      current = false;
    };
  }, [attempt]);

  const reload = useCallback(() => {
    setAnswer({});
    setAttempt((value) => value + 1);
  }, []);
  return {
    data: answer.data,
    error: answer.error,
    loading: !answer.data && !answer.error,
    reload,
  };
}

/** Les inscrits de dernière année qu'aucune affectation de l'année n'a encore placés. */
export function UnassignedStudents({
  assignments,
  applications,
}: {
  assignments: Assignment[];
  applications: Application[];
}) {
  const students = useFinalYear();
  const assigned = new Set(
    assignments.filter((a) => a.status === 'active').map((a) => a.studentId),
  );
  const pending = (studentId: string) =>
    applications.filter((a) => a.studentId === studentId && a.status === 'pending').length;

  return (
    <Loaded resource={students}>
      {(all) => {
        const rows = all.filter((student) => !assigned.has(student.id));
        return (
          <>
            <p role="status" className={styles.muted}>
              {countOf(rows.length, 'étudiant')} de {FINAL_YEAR} sans affectation, sur {all.length}{' '}
              inscrits
            </p>
            <DataTable
              caption="Étudiants sans affectation"
              hideCaption
              rows={rows}
              getRowKey={(student) => student.id}
              emptyMessage={`Tous les étudiants de ${FINAL_YEAR} ont une affectation.`}
              columns={[
                {
                  key: 'name',
                  header: 'Étudiant',
                  render: (s) => `${s.firstName} ${s.lastName}`,
                },
                { key: 'registrationNumber', header: 'Matricule' },
                {
                  key: 'pending',
                  header: 'Candidatures en attente',
                  align: 'right',
                  render: (s) => pending(s.id),
                },
              ]}
            />
          </>
        );
      }}
    </Loaded>
  );
}
